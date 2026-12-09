// Real Electron window, disposable profile, local HTTP fixture. Never signs a real user in.
/* global window */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { _electron as electron } from "playwright";
import { expect } from "@playwright/test";

const profile=await mkdtemp(join(tmpdir(),"vantage-desktop-smoke-"));
let origin,challenge,exchanges=0;
const server=createServer(async(req,res)=>{
  let raw=""; for await(const part of req)raw+=part;
  const body=raw?JSON.parse(raw):{};
  const json=value=>{res.setHeader("content-type","application/json");res.end(JSON.stringify(value));};
  if(req.url==="/api/desktop/link/start"){challenge=body.challenge;return json({userCode:"ABCD-EFGH",pollToken:"fixture-poll",verificationUri:`${origin}/desktop-link`,expiresIn:60,interval:1});}
  if(req.url==="/api/desktop/link/poll")return json({status:"approved",authCode:"fixture-authorization-code"});
  if(req.url==="/api/desktop/link/exchange"){
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body.verifier));
    assert.equal(Buffer.from(bytes).toString("hex"),challenge);exchanges++;
    return json({cookie:{name:"better-auth.session_token",value:"fixture-session-only",httpOnly:true,expiresAt:new Date(Date.now()+3600_000).toISOString()}});
  }
  if(req.url==="/"){res.end("<!doctype html><h1>Signed-in fixture</h1>");return;}
  res.writeHead(404);res.end();
});
await new Promise(resolveListen=>server.listen(0,"127.0.0.1",resolveListen));
origin=`http://127.0.0.1:${server.address().port}`;
const env={...process.env,VANTAGE_URL:origin}; delete env.ELECTRON_RUN_AS_NODE;
const launch=()=>electron.launch({args:[`--user-data-dir=${profile}`,resolve("apps/desktop")],env,timeout:30_000});
let app;
try{
  app=await launch();const page=await app.firstWindow();
  await page.getByText("Dark",{exact:true}).click();
  await page.getByRole("button",{name:"Continue"}).click();
  await expect(page.getByRole("button",{name:"Sign in with your browser"})).toBeVisible();
  await app.evaluate(({shell})=>{shell.openExternal=async()=>{};});
  await page.getByRole("button",{name:"Sign in with your browser"}).click();
  await expect(page.getByRole("heading",{name:"Signed-in fixture"})).toBeVisible();
  assert.equal(exchanges,1);
  const settings=await page.evaluate(()=>window.vantageDesktop.device.read());assert.equal(settings.theme,"dark");
  await page.evaluate(()=>window.vantageDesktop.device.save({acceleration:false}));
  await app.close();app=await launch();const again=await app.firstWindow();
  await expect(again.getByRole("heading",{name:"Signed-in fixture"})).toBeVisible();
  assert.equal(await app.evaluate(({app})=>app.isHardwareAccelerationEnabled()),false);
  await app.evaluate(async({session},base)=>{await session.fromPartition("persist:vantage").cookies.remove(base,"better-auth.session_token");},origin);
  await expect(again.getByRole("button",{name:"Sign in with your browser"})).toBeVisible();
  console.log("Passed: first run → browser protocol → signed-in window → quit/relaunch with GPU off → sign-out gate.");
}finally{await app?.close().catch(()=>{});server.close();await rm(profile,{recursive:true,force:true});}

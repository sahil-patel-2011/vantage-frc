// PLAYWRIGHT_BASE_URL=http://127.0.0.1:3456 node --import tsx scripts/marketing/capture-product-tour.ts
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { tourWorkspace } from "./tour-workspace";
import { fullWorkspaceStills } from "./full-workspace-stills";

async function main() {
  const origin = process.env.PLAYWRIGHT_BASE_URL ?? "";
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error("Specify the isolated loopback preview.");
  const out = resolve("apps/web/public/product-tour");
  const browser = await chromium.launch();
  try {
    for (const phone of [false,true]) {
      const viewport = phone ? {width:396,height:704} : {width:1408,height:792};
      const context = await browser.newContext({viewport,baseURL:origin,locale:"en-US",timezoneId:"America/New_York",
        serviceWorkers:"block",colorScheme:"light",reducedMotion:"reduce",deviceScaleFactor:2});
      const page = await context.newPage();
      await tourWorkspace(page,origin);
      page.setDefaultTimeout(12_000);
      await fullWorkspaceStills(page,origin,out,phone,()=>page.screenshot({animations:"disabled",style:"nextjs-portal{display:none!important}"}));
      await context.close();
    }
  } finally { await browser.close(); }
}
void main().catch(error=>{console.error(error);process.exitCode=1;});

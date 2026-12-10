import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium, expect, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { tourPaths, tourWorkspace } from "../marketing/tour-workspace";

const origin = process.env.PLAYWRIGHT_BASE_URL ?? "";
const dir = resolve(process.argv[2] || "brag-output", "captures");
async function main() {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error("A database-free loopback preview is required.");
  await mkdir(dir, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const phone of [false, true]) {
      const suffix = phone ? "-phone" : "";
      const viewport = phone ? {width:390,height:820} : {width:1344,height:820};
      const ctx = await browser.newContext({ baseURL:origin, viewport, deviceScaleFactor:2, reducedMotion:"reduce",
        locale:"en-US",timezoneId:"America/New_York", serviceWorkers:"block" });
      const p = await ctx.newPage();
      await tourWorkspace(p, origin);
      // The local Next dev toolbar is not a product control (on a phone its
      // fixed button physically sits over Home). Never paint it into a film.
      await p.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = "nextjs-portal{display:none!important}";
        document.head.append(style);
      }, {once:true}));
      p.on("pageerror", e => console.warn(`Capture runtime: ${e.message}`));
      await p.route("**/api/scouting/stations", r => r.request().method() === "POST"
        ? r.fulfill({ json:{status:"claimed"} }) : r.fallback());
      const snap = async (name:string, target:Page|Locator, crop?:{left:number;top:number;width:number;height:number}) => {
        await p.evaluate(()=>document.fonts.ready);
        const png = await target.screenshot({animations:"disabled"});
        const img = sharp(png);
        if (crop) img.extract({left:crop.left*2,top:crop.top*2,width:crop.width*2,height:crop.height*2});
        await img.webp({quality:95}).toFile(join(dir,`${name}${suffix}.webp`));
      };
      await p.goto(tourPaths.home);
      const board=p.getByTestId("dash-board-chip");
      await expect(board).toHaveText("Field crew"); await expect(p.getByText("Check bumper mounts",{exact:true})).toBeVisible();
      const points: Record<string, [number, number]> = {};
      const point = async (id:string, item:Locator, base:{x:number;y:number;width:number;height:number}) => {
        const box = await item.boundingBox();
        if (!box) throw Error(`Missing pointer target ${id}`);
        points[id] = [(box.x + box.width*.56 - base.x)/base.width, (box.y + box.height*.56 - base.y)/base.height];
      };
      await point("field",board,{x:0,y:0,...viewport});
      await snap("field",p);
      if (phone) {
        const dock = p.locator(".soft-island").first();
        const topbar = p.locator("header.soft-topbar").first();
        await point("dock",dock.getByRole("link",{name:"Home",exact:true}),(await dock.boundingBox())!);
        await point("topbar",p.getByRole("button",{name:"Open menu and search"}),(await topbar.boundingBox())!);
        await snap("dock",dock);
        await snap("topbar",topbar);
      }
      if (!phone) {
        await snap("rail",p,{left:0,top:0,width:685,height:532});
        await snap("score",p.locator('[data-widget-type="next_match"] .dash-widget'));
      }
      await board.click();
      const pick=p.getByRole("menuitemradio",{name:"Shop night"});
      await expect(pick).toBeVisible();
      await snap("open",p);
      await snap("boards",p.getByRole("menu").filter({has:pick}));
      const menuBox = await p.getByRole("menu").filter({has:pick}).boundingBox();
      if (!menuBox) throw Error("No board choices");
      const menuLeft = phone ? 0 : Math.max(0, Math.floor(menuBox.x) - 155);
      const menuTop = Math.max(0, Math.floor(menuBox.y) - 72);
      const menuCrop = {left:menuLeft,top:menuTop,width:phone?390:690,height:Math.min(390,viewport.height-menuTop)};
      await point("board-context",pick,{x:menuLeft,y:menuTop,...menuCrop});
      await snap("board-context",p,menuCrop);
      await pick.click(); await expect(board).toHaveText("Shop night");
      const notice = p.getByTestId("dash-toast").filter({hasText:"Switched to Shop night"});
      await expect(notice).toBeVisible();
      await notice.getByRole("button",{name:"Dismiss"}).click();
      await expect(notice).toBeHidden();
      await snap("shop",p);
      await snap("tasks",p.getByTestId("home-tasks"));
      if (phone) {
        await p.getByRole("button",{name:"Open menu and search"}).click();
        const dialog=p.getByRole("dialog",{name:"Menu and search"});
        await expect(dialog).toBeVisible(); await snap("menu",dialog);
        await dialog.getByRole("combobox").fill("cal");
        await expect(dialog.getByRole("option").filter({hasText:/calendar/i}).first()).toBeVisible();
        await snap("typing",dialog);
        await dialog.getByRole("combobox").fill("calendar");
        const calendar=dialog.getByRole("option").filter({hasText:/calendar/i}).first();
        await expect(calendar).toBeVisible();
        await point("search",calendar,(await dialog.boundingBox())!);
        await snap("search",dialog);
        await calendar.click();
        await expect(p).toHaveURL(/calendar/);
        await p.getByRole("button",{name:"List",exact:true}).click();
        await expect(p.getByText("Drive-team briefing",{exact:true}).first()).toBeVisible();
        await snap("agenda",p.locator(".tc-layout > section").first(),{left:0,top:0,width:350,height:318});
        await p.getByRole("navigation",{name:"Places"}).getByRole("link",{name:"Home",exact:true}).click();
        await expect(p).toHaveURL(/dashboard/);
        await expect(board).toBeVisible();
        await snap("returned",p);
      }
      {
        await p.goto(tourPaths.scout);
        const stations=p.locator("section.qs-section").filter({has:p.getByRole("heading",{name:"Qual 32"})});
        await expect(stations.getByRole("button",{name:/^Scout team/})).toHaveCount(6);
        await point("stations",stations.getByRole("button",{name:/^Scout team 4112,/}),(await stations.boundingBox())!);
        await snap("stations",stations);
        await stations.getByRole("button",{name:/^Scout team 4112,/}).click();
        await expect(p.getByRole("button",{name:"Change robot"})).toContainText("4112");
        const form=p.locator(".qs-match").first();
        const box=await form.boundingBox();
        if (!box) throw Error("No match form to film");
        await snap("robot",form,{left:0,top:0,width:Math.floor(box.width),height:Math.min(Math.floor(box.height),430)});
      }
      await writeFile(join(dir,`points${suffix}.json`),JSON.stringify(points,null,2));
      console.log(`Captured and exercised ${phone?"phone navigation":"desktop board and station selection"} in the practice workspace.`);
      await ctx.close();
    }
  } finally { await browser.close(); }
}
void main().catch(e=>{ console.error(e); process.exitCode=1; });

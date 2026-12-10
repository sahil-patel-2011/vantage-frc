// PLAYWRIGHT_BASE_URL=http://127.0.0.1:3456 node --import tsx scripts/marketing/capture-product-tour.ts
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, expect, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { tourPaths, tourWorkspace } from "./tour-workspace";

async function main() {
  const origin = process.env.PLAYWRIGHT_BASE_URL ?? "";
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error("Specify the isolated loopback preview.");
  const out = resolve("apps/web/public/product-tour");
  await mkdir(out,{recursive:true});
  const browser = await chromium.launch();
  try {
    for (const phone of [false,true]) {
      const suffix = phone ? "-phone" : "";
      const viewport = phone ? {width:390,height:680} : {width:1344,height:820};
      const context = await browser.newContext({viewport,baseURL:origin,locale:"en-US",timezoneId:"America/New_York",
        serviceWorkers:"block",colorScheme:"light",reducedMotion:"reduce",deviceScaleFactor:1});
      const page = await context.newPage();
      await tourWorkspace(page,origin);
      page.setDefaultTimeout(12_000);
      const still = async (id:string, target:Page|Locator) => {
        await page.evaluate(()=>document.fonts.ready);
        const shot = await target.screenshot({animations:"disabled"});
        const info = await sharp(shot).webp({quality:87,effort:5}).toFile(`${out}/${id}${suffix}.webp`);
        console.log(`${id}${suffix}: ${info.width}×${info.height}, ${info.size} bytes`);
      };
      await page.goto(tourPaths.home);
      const result = page.getByRole("group",{name:"Alliance scores"}).or(page.locator("dl[aria-label='Alliance scores']"));
      await expect(result).toBeVisible();
      await expect(page.getByTestId("dash-board-chip")).toHaveText("Field crew");
      await expect(page.getByTestId("home-tasks")).toContainText("Check bumper mounts");
      await expect(page.getByRole("alert").filter({hasText:/could not|unavailable|failed/i})).toHaveCount(0);
      await still("home",page);
      await still("forecast",page.locator('[data-widget-type="next_match"] .dash-widget'));
      // Capture the same action a member takes. Only fixture requests can change state.
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screencast.start({path:`${out}/boards${suffix}.webm`,size:viewport});
      await page.waitForTimeout(650);
      await page.getByTestId("dash-board-chip").click();
      await page.waitForTimeout(800);
      await page.getByRole("menuitemradio",{name:"Shop night"}).click();
      await expect(page.getByTestId("dash-board-chip")).toHaveText("Shop night");
      await expect(page.getByTestId("home-tasks")).toBeVisible();
      await page.waitForTimeout(1200);
      await page.screencast.stop();
      await page.goto(tourPaths.scout);
      const stations = page.locator("section.qs-section").filter({has:page.getByRole("heading",{name:"Qual 32"})});
      await expect(stations.getByRole("button",{name:/^Scout team/})).toHaveCount(6);
      await expect(stations.getByRole("button",{name:/Currently scouting/})).toBeEnabled();
      await still("scout",stations);
      await page.goto(tourPaths.build);
      await expect(page.getByRole("list",{name:"CAD setup progress"})).toBeVisible();
      const guide = page.getByRole("region",{name:"Set up Onshape for FRC"});
      await expect(guide.getByRole("link",{name:/FRCDesignApp in/})).toBeVisible();
      await still("build",guide);
      await page.goto(tourPaths.plan);
      await page.getByRole("button",{name:"List",exact:true}).click();
      await expect(page.getByText("Drive-team briefing",{exact:true}).first()).toBeVisible();
      const agenda = page.locator(".tc-layout > section").first();
      await still("plan",agenda);
      await page.goto(tourPaths.picks);
      const first = page.locator(".strategy-pick-column").filter({has:page.getByRole("heading",{name:"First picks",exact:true})});
      await expect(first.locator("ul > li")).toHaveCount(2);
      await still("picks",phone ? first : page.locator(".strategy-pick-columns"));
      await context.close();
    }
  } finally { await browser.close(); }
}
void main().catch(error=>{console.error(error);process.exitCode=1;});

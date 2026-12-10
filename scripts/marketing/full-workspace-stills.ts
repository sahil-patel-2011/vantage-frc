import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { tourPaths } from "./tour-workspace";

/** Navigation and a normal page scroll select the subject. Capture the entire
 * window every time: no locator screenshot, image extract or zoom-to-fit. */
export async function fullWorkspaceStills(p:Page, origin:string, dir:string, phone:boolean, capture:()=>Promise<Buffer>) {
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error("The gallery requires a loopback workspace.");
  await mkdir(dir,{recursive:true});
  const settle=async (target:Locator)=>{
    await target.waitFor({state:"visible"});
    await target.evaluate(el=>{
      const b=el.getBoundingClientRect();
      if(b.top<64 || b.bottom>innerHeight-65) el.scrollIntoView({block:"center",behavior:"instant"});
    });
  };
  const shot=async(name:string)=>{
    await p.evaluate(()=>document.fonts.ready);
    await p.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    const raw=await capture();
    const [width,height]=phone?[792,1408]:[1536,864];
    const image=sharp(raw), info=await image.metadata();
    if(Math.abs(info.width!/info.height!-width/height)>.005) throw Error(`Unexpected full-window aspect for ${name}`);
    await image.resize(width,height,{fit:"contain",background:"#f5f5f7"}).webp({quality:90}).toFile(join(dir,name+(phone?"-phone":"")+".webp"));
    console.log(`Full ${phone?"phone":"desktop"} viewport: ${name} (${width}×${height})`);
  };
  await p.goto(origin+tourPaths.home);
  const board=p.getByTestId("dash-board-chip");
  await expect(board).toHaveText("Field crew");await expect(p.getByText("Check bumper mounts",{exact:true})).toBeVisible();
  await board.click();
  await p.getByRole("menuitemradio",{name:"Shop night"}).click();
  const toast=p.getByTestId("dash-toast");
  await expect(toast).toContainText("Switched to Shop night");
  await toast.getByRole("button",{name:"Dismiss"}).click();
  await shot("home");
  await board.click();await p.getByRole("menuitemradio",{name:"Field crew"}).click();
  await expect(toast).toContainText("Switched to Field crew");
  await toast.getByRole("button",{name:"Dismiss"}).click();
  await settle(p.getByRole("group",{name:"Projected score"}));await shot("forecast");
  await p.goto(origin+tourPaths.scout);
  const stations=p.locator("section.qs-section").filter({has:p.getByRole("heading",{name:"Qual 32"})});
  await expect(stations.getByRole("button",{name:/^Scout team/})).toHaveCount(6);
  await settle(stations);await shot("scout");
  await p.goto(origin+tourPaths.build);
  const guide=p.getByRole("region",{name:"Set up Onshape for FRC"});
  await expect(guide.getByRole("link",{name:/FRCDesignApp in/})).toBeVisible();
  await settle(guide.getByRole("heading").first());await shot("build");
  await p.goto(origin+tourPaths.plan);await p.getByRole("button",{name:"List",exact:true}).click();
  await settle(p.getByText("Drive-team briefing",{exact:true}).first());await shot("plan");
  await p.goto(origin+tourPaths.picks);
  const first=p.locator(".strategy-pick-column").filter({has:p.getByRole("heading",{name:"First picks",exact:true})});
  await expect(first.locator("ul > li")).toHaveCount(2);
  await settle(first);await shot("picks");
}

import { expect, test, type Page } from "@playwright/test";
import { tourOrg, tourPaths, tourWorkspace } from "../../scripts/marketing/tour-workspace";
import { baseOrigin } from "../browser/session";
import { searchOpener, searchPalette } from "../browser/nav";
import { accessible } from "./fixture";

async function publicPage(page:Page) {
  await page.route("**/api/**",route=>{
    const path=new URL(route.request().url()).pathname;
    return route.fulfill({contentType:"application/json",body:JSON.stringify(path==="/api/auth/get-session"?null:path==="/api/waitlist"?{status:"ready"}:{publicSignup:false})});
  });
}

test("the pinned product screen tracks chapters in both directions and keeps normal anchor navigation",async({page},info)=>{
  await page.setViewportSize({width:1280,height:850}); await publicPage(page); await page.goto("/");
  const tour=page.locator("#season"), stage=tour.locator(".tour-sticky");
  await expect(tour).toHaveAttribute("data-guided","true");
  await page.getByRole("link",{name:"Tour the workspace",exact:true}).click();
  await expect(page).toHaveURL(/#season$/);
  const pinnedTop=await stage.evaluate(el=>parseFloat(getComputedStyle(el).top));
  for(const [id,title] of [["scout","Quick scout"],["picks","Pick list"],["strategy","Match forecast"],["build","Onshape setup"]] as const){
    await page.locator(`#${id}`).evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
    await expect(stage.locator(".tour-label")).toContainText(title);
    await expect(tour.locator(".tour-shot[data-show=true]")).toHaveCount(1);
    const box=await stage.boundingBox(); expect(box).not.toBeNull();
    // At the first anchor the stage may not yet have reached its sticky inset.
    if(id==="picks" || id==="strategy")expect(Math.abs(box!.y-pinnedTop)).toBeLessThan(3);
    if(id==="strategy"){
      await accessible(page,"#season");
      await page.screenshot({path:info.outputPath("side-by-side.png"),animations:"disabled"});
    }
  }
  await page.goto("/#learn");
  await expect(stage.locator(".tour-label")).toContainText("Onshape setup");
});

for(const width of [320,390,1280]) test(`at ${width}px reduced motion keeps real pictures beside their chapters without autoplay`,async({page},info)=>{
  await page.setViewportSize({width,height:840}); await page.emulateMedia({reducedMotion:"reduce"});
  const videos:string[]=[]; page.on("request",r=>{if(r.url().endsWith(".mp4"))videos.push(r.url());});
  await publicPage(page); await page.goto("/");
  const demo = page.getByRole("figure",{name:"Dashboard walkthrough"});
  await expect(demo.getByRole("button",{name:"Play demo"})).toBeVisible();
  await expect(page.locator(".tour-sticky")).toHaveCount(0);
  for(const item of await page.locator(".tour-inline img").all()){
    await item.scrollIntoViewIfNeeded();
    await expect.poll(()=>item.evaluate(el=>el instanceof HTMLImageElement && el.complete && el.naturalWidth>0)).toBe(true);
    expect(await item.evaluate(el=>(el as HTMLImageElement).currentSrc)).toContain(width<641?"-phone.webp":".webp");
    const dimensions = await item.evaluate(node => {
      const img = node as HTMLImageElement;
      const source = img.currentSrc.endsWith("-phone.webp") ? img.parentElement!.querySelector("source")! : img;
      return { actual: [img.naturalWidth, img.naturalHeight], declared: [Number(source.getAttribute("width")), Number(source.getAttribute("height"))] };
    });
    expect(dimensions.actual).toEqual(dimensions.declared);
  }
  expect(videos).toEqual([]);
  await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  await accessible(page);
  if(width!==320)await page.screenshot({path:info.outputPath("landing.png"),animations:"disabled"});
  await demo.getByRole("button",{name:"Play demo"}).click();
  await expect(demo.getByRole("button",{name:"Pause demo"})).toBeVisible();
  await demo.getByRole("button",{name:"Pause demo"}).click();
  await expect(demo.getByRole("button",{name:"Resume demo"})).toBeVisible();
  expect(videos[0]).toContain(width<641?"field-to-shop-phone.mp4":"field-to-shop.mp4");
});

test("without JavaScript the dashboard poster, all five screens and deep links are still readable",async({browser})=>{
  const context=await browser.newContext({javaScriptEnabled:false,baseURL:baseOrigin(),viewport:{width:1280,height:850}});
  try{
    const page=await context.newPage(); await page.goto("/");
    await expect(page.locator(".demo-screen img")).toBeVisible();
    await expect(page.locator(".tour-inline img:visible")).toHaveCount(5);
    await expect(page.locator(".demo-window button")).toHaveCount(0);
    const build=page.getByRole("navigation",{name:"Product tour chapters"}).getByRole("link",{name:"Build"});
    await build.click(); await expect(page).toHaveURL(/#build$/);
    await expect(page.locator("#build a")).toHaveAttribute("href","/features/cad");
  }finally{await context.close();}
});

test("the dashboard film pauses offscreen and a failed download leaves a real responsive poster",async({page})=>{
  await publicPage(page); await page.setViewportSize({width:1280,height:850}); await page.goto("/");
  const demo=page.getByRole("figure",{name:"Dashboard walkthrough"}), player=demo.locator("video");
  await demo.locator(".demo-screen").scrollIntoViewIfNeeded();
  await expect(demo.getByRole("button",{name:"Pause demo"})).toBeVisible();
  await page.locator("#trust").evaluate(el=>el.scrollIntoView({behavior:"instant"}));
  await expect.poll(()=>player.evaluate(el=>el.paused)).toBe(true);
  await page.route("**/films/*.mp4",route=>route.abort());
  await page.reload(); await demo.scrollIntoViewIfNeeded();
  await expect.poll(()=>player.evaluate(el=>el.error!==null)).toBe(true);
  await expect(demo.locator("video")).toHaveAttribute("data-show","false");
  await expect(demo.getByRole("img")).toBeVisible();
  await expect(demo.getByRole("button")).toHaveCount(0);
});

test("a data-saving visitor gets the static dashboard until they explicitly play it",async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,"connection",{configurable:true,value:{saveData:true}}));
  await publicPage(page); await page.goto("/");
  const demo=page.getByRole("figure",{name:"Dashboard walkthrough"});
  await demo.scrollIntoViewIfNeeded();
  await expect(demo.getByRole("button",{name:"Play demo"})).toBeVisible();
  await expect(demo.locator("video")).not.toHaveAttribute("src",/.+/);
  await demo.getByRole("button",{name:"Play demo"}).click();
  await expect(demo.getByRole("button",{name:"Pause demo"})).toBeVisible();
});

test("Home distinguishes the projected score, keyboard-jumps to a visible card and doesn't expose hidden content",async({page})=>{
  await tourWorkspace(page,baseOrigin()); await page.setViewportSize({width:1280,height:800}); await page.goto(tourPaths.home);
  await expect(page.locator(".nm-projection")).toContainText("Projected score");
  await expect(page.locator(".dash-final-score dl")).toContainText("Opponent");
  await page.locator("main").evaluate(el=>{const hidden=document.createElement("section");hidden.hidden=true;hidden.innerHTML="<h2>Hidden report title</h2>";el.append(hidden);});
  await searchOpener(page).click();
  const palette=searchPalette(page); await palette.getByText("On this page",{exact:true}).click();
  const group=palette.getByRole("group",{name:"Jump to a section"});
  await expect(group.getByText("Hidden report title")).toHaveCount(0);
  const report=page.locator("main section").filter({has:page.locator("h2",{hasText:"Hidden report title"})}).last();
  await report.evaluate(el=>el.removeAttribute("hidden"));
  await expect(group.getByRole("button",{name:"Hidden report title"})).toBeVisible();
  await report.locator("h2").evaluate(el=>{el.firstChild!.nodeValue="Visible report";});
  await expect(group.getByRole("button",{name:"Visible report"})).toBeVisible();
  await page.getByRole("heading",{name:"Visible report",exact:true}).evaluate(el=>{el.remove();});
  await expect(group.getByRole("button",{name:"Visible report"})).toHaveCount(0);
  await group.getByRole("button",{name:"Coming up",exact:true}).press("Enter");
  await expect(palette).toBeHidden();
  const heading=page.getByRole("heading",{name:"Coming up",exact:true});
  await expect(heading).toBeFocused(); await expect(heading).toBeInViewport();
});

test("a quiet saved board reveals its cards without editing or sending a write",async({page})=>{
  await tourWorkspace(page,baseOrigin()); let writes=0;
  await page.route("**/api/dashboards?**",r=>{
    if(r.request().method()!=="GET")writes++;
    return r.fulfill({json:{role:"owner",active:{id:"quiet",name:"Quiet board",scope:"personal",
      layout:[{i:"result",type:"recent_result",x:0,y:0,w:6,h:3}]},widgets:{recent_result:{type:"recent_result",status:"empty"}},context:{tbaConfigured:true}}});
  });
  page.on("request",r=>{if(r.method()==="POST"&&new URL(r.url()).pathname==="/api/dashboards")writes++;});
  await page.goto(`/dashboard?orgId=${tourOrg}`);
  await expect(page.getByText("Your board is quiet",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Show quiet widgets",exact:true}).click();
  await expect(page.locator('[data-widget-type="recent_result"]')).toBeVisible(); expect(writes).toBe(0);
});

test("missing scores stay unknown, confirmed zeroes are shown, and old cached alliance keys still identify robots",async({page})=>{
  await tourWorkspace(page,baseOrigin());
  let score:number|null=null;
  await page.route("**/api/dashboards?**",r=>r.fulfill({json:{role:"owner",active:{id:"archived",scope:"personal",name:"Archived board",
    layout:["recent_result","next_match"].map((type,i)=>({i:type,type,x:i*6,y:0,w:6,h:4}))},context:{tbaConfigured:true},
    widgets:{recent_result:{type:"recent_result",status:"live",data:{us:score,opp:0,matchKey:"2026gagr_qm1"}},
      next_match:{type:"next_match",status:"live",data:{compLevel:"qm",matchNumber:2,matchKey:"2026gagr_qm2",
        redAlliance:{team_keys:["frc832","frc1648","frc8100"]},blueAlliance:{teamKeys:["frc3635","frc2974","frc3318"]}}}}}}));
  await page.route("**/api/match-brief",r=>r.fulfill({json:{status:"ready",brief:{winChance:null}}}));
  await page.goto(tourPaths.home);
  await expect(page.getByText("The final score hasn’t been posted.")).toBeVisible();
  await expect(page.getByText("832 · 1648 · 8100",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Predict this match",exact:true}).click();
  await expect(page.locator(".nm-predict.is-done")).toContainText("Prediction ready");
  await expect(page.locator(".nm-predict.is-done")).not.toContainText("%");
  score=0; await page.reload();
  await expect(page.locator(".dash-final-score")).toContainText("Tied");
  await expect(page.locator(".dash-final-score dd")).toHaveText(["0","0"]);
});

import { expect, test } from "@playwright/test";
import guide from "../../apps/web/lib/help/navigation-film.json";
import { NAVIGATION_FILM, PUBLIC_PRODUCT_FILM_FILES } from "../../apps/web/lib/product-films";
import { accessible, isolateUi } from "./fixture";

test("the manual keeps a search typed before the page becomes interactive", async ({page,context}) => {
  await isolateUi(page,context);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/_next/**", async route => {
    if(route.request().resourceType() === "script") await gate;
    await route.continue();
  });
  try {
    await page.goto("/help?q=bottom%20bar",{waitUntil:"commit"});
    const search=page.getByLabel("Search the manual");
    await expect(search).toHaveValue("bottom bar");
    await search.fill("navigation tutorial");
  } finally { release(); }
  await expect(page.getByRole("heading",{name:/for “navigation tutorial”/})).toBeVisible();
  await expect(page).toHaveURL(/[?&]q=navigation(?:[+]|%20)tutorial/);
  await page.reload();
  await expect(page.getByLabel("Search the manual")).toHaveValue("navigation tutorial");
  await page.getByRole("button",{name:"Clear search"}).click();
  await expect(page.getByLabel("Search the manual")).toHaveValue("");
});

test("a member finds the navigation tutorial, plays it, and can read the same instructions without sound", async ({ page, context }) => {
  await isolateUi(page, context);
  await page.setViewportSize({width:390,height:844});
  await page.goto("/help");
  await page.getByLabel("Search the manual").fill("navigation tutorial");
  await page.getByRole("list",{name:"Search results"}).getByRole("link",{name:/Includes a navigation video/}).click();
  await expect(page).toHaveURL(/\/docs\/bottom-island/);
  const region = page.getByRole("region",{name:guide.title});
  const player=region.locator("video");
  await expect(player).toHaveAttribute("controls","");
  await expect(player).toHaveAttribute("preload","none");
  expect(await player.evaluate(v=>v.paused && !v.autoplay)).toBe(true);
  await region.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(region.locator("li")).toHaveText(guide.steps.map(s=>s.spoken));
  await accessible(page, "#navigation-video");
  await player.evaluate(async v=>{v.muted=true;v.textTracks[0]!.mode="showing";await v.play();});
  await expect.poll(()=>player.evaluate(v=>v.currentTime)).toBeGreaterThan(0);
  await expect.poll(()=>player.evaluate(v=>v.textTracks[0]?.cues?.length??0)).toBeGreaterThanOrEqual(guide.steps.length);
  expect(await player.evaluate(v=>v.duration)).toBeCloseTo(guide.seconds,1);
});

test("even a video failure before hydration exposes the transcript and leaves unrelated help unchanged", async ({ page, context }) => {
  await isolateUi(page, context);
  await page.route(`**${NAVIGATION_FILM.video}`,r=>r.abort());
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/_next/**", async route => {
    if(route.request().resourceType()==="script") await gate;
    await route.continue();
  });
  try {
    await page.goto("/help/bottom-island",{waitUntil:"commit"});
    const video=page.locator("#navigation-video video");
    await video.evaluate(el=>{const v=el as HTMLVideoElement;v.muted=true;v.preload="auto";v.load();void v.play().catch(()=>{});});
    await expect.poll(()=>video.evaluate(el=>(el as HTMLVideoElement).error?.code??0)).toBeGreaterThan(0);
  }finally{release();}
  await expect(page.getByText("The video couldn’t load. The same instructions are below.")).toBeVisible();
  await expect(page.locator("#navigation-video li").first()).toBeVisible();
  await page.goto("/help/scouting-offline");
  await expect(page.getByRole("heading",{level:1})).toBeVisible();
  await expect(page.locator("#navigation-video")).toHaveCount(0);
});

test("the three shipped movies support seeking and the transcript matches the captions", async ({ request }) => {
  for (const asset of PUBLIC_PRODUCT_FILM_FILES.filter(s=>s.endsWith(".mp4"))) {
    const r=await request.get(asset,{headers:{Range:"bytes=0-63"},maxRedirects:0});
    expect(r.status(),asset).toBe(206);
    expect(r.headers()["content-type"]).toMatch(/^video\/mp4/);
    expect((await r.body()).length).toBe(64);
  }
  const cc=await request.get(NAVIGATION_FILM.captions,{maxRedirects:0});
  expect(cc.status()).toBe(200);
  expect(cc.headers()["content-type"]).toMatch(/^text\/vtt/);
  const vtt=await cc.text();
  const spoken=vtt.split("\n").filter(s=>s && s!=="WEBVTT" && !s.includes("-->")).join(" ");
  expect(spoken).toBe(guide.steps.map(s=>s.spoken).join(" "));
});

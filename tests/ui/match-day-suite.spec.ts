import { expect, test } from "@playwright/test";
import { isolateUi, orgId, userId } from "./fixture";
import { baseOrigin } from "../browser/session";
import { changedChatAccount } from "../../apps/web/lib/chat/session-binding";

test("the match wall keeps the stream beside the clock and the same match's score", async ({ page }, info) => {
  const key = "2027fixture_qm12";
  await page.route("**/api/display/snapshot?**", route => route.fulfill({ json: {
    board: { name: "Match day · fixture", preset: "custom", widgets: [{ type: "next_match" }, { type: "prediction" },
      { type: "pit_stream", config: { url: "https://www.youtube.com/live/fixture1234" } }] },
    organization: { teamNumber: 6925, name: "Practice team" }, activeEvent: { name: "Practice field" },
    nextMatch: { matchKey: key, compLevel: "qm", matchNumber: 12, scheduledTime: new Date(Date.now()+240000).toISOString(),
      redAlliance: { teamKeys: ["frc1","frc2","frc3"] }, blueAlliance: { teamKeys: ["frc4","frc6925","frc6"] } },
    prediction: null, scouting: { reports: 0, assignments: 0, openDisagreements: 0 }, updatedAt: new Date().toISOString(),
  } }));
  await page.route("**/api/display/intel?**", route => route.fulfill({ json: { intel: null, forecast: { matchKey:key,red:84,blue:72,pRed:.61,observedMatches:10 } } }));
  await page.route("https://www.youtube-nocookie.com/**", route => route.fulfill({ contentType:"text/html; charset=utf-8", body:'<body style="display:grid;place-items:center;background:#18242b;color:white;font:22px system-ui">Field stream · browser fixture</body>' }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/display/pit?token=layout-fixture");
  await expect(page.getByText("Qual 12", {exact:true})).toBeVisible();
  await expect(page.getByText(/39% chance our alliance wins/)).toBeVisible();
  const stream = page.getByTitle("Live field stream"), clock = page.locator(".wall-clock");
  await expect(stream).toHaveAttribute("referrerpolicy","origin");
  expect((await clock.boundingBox())!.x).toBeLessThan((await stream.boundingBox())!.x);
  await page.screenshot({path: info.outputPath("match-wall.png")});
  await page.setViewportSize({width:390,height:844});
  expect((await clock.boundingBox())!.y).toBeLessThan((await stream.boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("an unsent chat survives a fresh page, stays in its own conversation, and is cleared by an acknowledged send", async ({ page, context }) => {
  await isolateUi(page, context);
  const threads = [{id:"aaaaaaaa-1111-4111-8111-111111111111",scope:"private",title:"Drive practice",owned:true}];
  const messages: { id: string; role: string; content: string }[] = [];
  let sends = 0;
  await page.route("**/api/agent?**", route => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({json:params.get("part")==="connection"?{aiConnection:{configured:true}}:{
      userId,orgId,threads, messages, selected: params.has("threadId") ? threads[0] : null, role:"owner",skills:[],memories:[],
      aiConnection:{configured:true}, hasOlder:false,
    }});
  });
  await page.route("**/api/agent", route => {
    const body = route.request().postDataJSON(); sends++;
    messages.push({id:"message",role:"user",content:body.message});
    return route.fulfill({json:{messages}});
  });
  const path = `/ai?orgId=${orgId}`;
  await page.goto(path);
  const composer = page.getByRole("textbox",{name:"Message",exact:true});
  await composer.fill("New chat draft");
  await page.getByRole("button",{name:"Drive practice",exact:true}).click();
  await expect(composer).toHaveValue("");
  await composer.fill("Which partners placed high?");
  await page.reload();
  await expect(composer).toHaveValue("Which partners placed high?");
  expect(sends).toBe(0);
  await page.getByRole("button",{name:"Send",exact:true}).click();
  await expect(composer).toHaveValue("");
  await expect(page.getByText("Which partners placed high?", {exact:true})).toBeVisible();
  await page.getByRole("button",{name:"New chat",exact:true}).click();
  await expect(composer).toHaveValue("New chat draft");
  expect(sends).toBe(1);
});

test("FRCDesign setup stays usable without a CAD provider", async ({page,context}) => {
  await isolateUi(page,context);
  await page.goto(`/cad/setup?orgId=${orgId}#frcdesign`);
  const guide=page.getByRole("region",{name:"Set up Onshape for FRC"});
  await expect(guide.getByRole("link",{name:/FRCDesignApp in/})).toHaveAttribute("href",/^https:\/\/appstore\.onshape\.com/);
  await guide.locator("summary").click();
  await expect(guide.getByRole("link",{name:"Record a prototype trial"})).toHaveAttribute("href",`/prototype-tracker?orgId=${orgId}`);
});

test("first send locks the privacy scope, preserves a failed prompt, and deletion is explicit", async ({page,context}) => {
  await isolateUi(page,context);
  const id="aaaaaaaa-1111-4111-8111-111111111113";
  const chat={id,title:"First question",scope:"private",owned:true};
  let created=false, deleted=false;
  const turnIds:string[]=[];
  let finishCreate!:()=>void;
  const hold=new Promise<void>(resolve=>{finishCreate=resolve;});
  await page.route("**/api/agent?**",route=>route.fulfill({json:new URL(route.request().url()).searchParams.has("part")?{aiConnection:{configured:true}}:{
    orgId,userId,threads:created&&!deleted?[chat]:[],selected:created&&!deleted?chat:null,messages:[],role:"owner",aiConnection:{configured:true}}}));
  await page.route("**/api/agent",async route=>{
    const body=route.request().postDataJSON();
    if(route.request().method()==="DELETE"){ expect(body.threadId).toBe(id); deleted=true; return route.fulfill({json:{deleted:true}}); }
    if(body.action==="thread"){await hold; created=true; return route.fulfill({json:{threadId:id}});}
    expect(body.scope).toBe("private"); turnIds.push(body.clientTurnId);
    return turnIds.length===1?route.fulfill({status:503,json:{error:"Couldn’t confirm the reply."}}):route.fulfill({json:{messages:[
      {id:"u",role:"user",content:body.message},{id:"a",role:"assistant",content:"Practice note recorded."}]}});
  });
  await page.goto(`/ai?orgId=${orgId}`);
  const text=page.getByRole("textbox",{name:"Message",exact:true});
  await text.fill("First question");
  await page.locator(".ch-privacy summary").click();
  await page.getByRole("button",{name:"Send",exact:true}).click();
  await expect(page.locator('input[name="ask-scope"]').last()).toBeDisabled();
  finishCreate();
  await expect(page.getByText("Couldn’t confirm the reply.")).toBeVisible();
  await page.reload();
  await expect(text).toHaveValue("First question");
  await page.getByRole("button",{name:"Send",exact:true}).click();
  await expect(text).toHaveValue("");
  expect(turnIds).toHaveLength(2); expect(turnIds[1]).toBe(turnIds[0]);
  await page.locator(".ask-options summary").click();
  await page.getByRole("button",{name:"Delete this chat"}).click();
  expect(deleted).toBe(false);
  await page.getByRole("button",{name:"Delete chat",exact:true}).click();
  await expect(page.getByRole("button",{name:"First question",exact:true})).toHaveCount(0);
  expect(deleted).toBe(true);
});

test("the saved Pit TV layout keeps the stream and tile order after reload", async ({page,context}) => {
  await isolateUi(page,context);
  let board: { id:string; name:string; preset:string; widgets:{type:string;config?:{url:string}}[] } | null=null;
  await page.route("**/api/display/boards**",route=>{
    if(route.request().method()==="POST"){
      board=route.request().postDataJSON();
      return route.fulfill({status:201,json:{id:board!.id}});
    }
    return route.fulfill({json:{canManage:true,boards:board?[board]:[],tokens:[],activeEventKey:"2027fixture"}});
  });
  await page.goto(`/display?orgId=${orgId}`);
  await page.locator(".disp-build-fold > summary").click();
  await page.getByLabel("Starting layout").selectOption("match_wall");
  await page.getByLabel("Board name").fill("Drive station TV");
  await page.getByLabel("YouTube field stream").fill("https://www.youtube.com/live/fixture1234");
  await page.getByRole("button",{name:"Save board",exact:true}).click();
  await expect(page.getByText('Saved "Drive station TV".')).toBeVisible();
  expect(board).toMatchObject({preset:"custom",widgets:[{type:"next_match"},{type:"prediction"},{type:"pit_stream",config:{url:"https://www.youtube.com/live/fixture1234"}},{type:"team_intel"}]});
  await page.reload();
  const saved=page.locator(".disp-board-row").filter({hasText:"Drive station TV"});
  await saved.getByRole("button",{name:/More/}).click();
  await page.getByRole("menuitem",{name:"Edit",exact:true}).click();
  await expect(page.getByLabel("YouTube field stream")).toHaveValue("https://www.youtube.com/live/fixture1234");
  await expect(page.locator(".display-preview-grid.is-wall")).toBeVisible();
});

test("quitting and reopening a persistent browser profile restores only that account’s unsent question", async ({ playwright, browserName }, info) => {
  const profile = info.outputPath("restart-profile");
  const prompt = "Check our gripper release before queue";
  for (const [visit, identity] of [userId,"other-scout",userId].entries()) {
    const context = await playwright[browserName].launchPersistentContext(profile, {baseURL:baseOrigin(),headless:true});
    try {
      const page = await context.newPage();
      await isolateUi(page,context);
      await page.route("**/api/agent?**", route => route.fulfill({ json:{orgId,userId:identity,role:"scout",
        threads:[],memories:[],skills:[],aiConnection:{configured:false}} }));
      await page.goto(`/ai?orgId=${orgId}`);
      const text=page.getByRole("textbox",{name:"Message",exact:true});
      await expect(text).toHaveValue(visit===2?prompt:"");
      if (visit===0) {
        await text.fill(prompt);
        await expect(page.getByText("Unsent · saved on this device")).toBeVisible();
      }
    } finally { await context.close(); }
  }
});

test("retry recovers the draft in its original older chat after a temporary history outage", async ({page,context}) => {
  await isolateUi(page,context);
  const recent = {id:"aaaaaaaa-1111-4111-8111-111111111101",title:"Newest chat",scope:"private",owned:true};
  const older = {...recent,id:"aaaaaaaa-1111-4111-8111-111111111102",title:"Earlier event"};
  const common = {userId,orgId,role:"owner",skills:[],memories:[],aiConnection:{configured:false}};
  let outage = false;
  await page.route("**/api/agent?**", route => {
    const p = new URL(route.request().url()).searchParams;
    if (p.has("part")) return route.fulfill({json:{aiConnection:common.aiConnection}});
    if (p.has("before")) return route.fulfill({json:{...common,threads:[older],hasOlder:false}});
    if (p.has("threadId") && outage) return route.fulfill({status:503,json:{error:"History temporarily unavailable"}});
    return route.fulfill({json:{...common,threads:[recent],hasOlder:true,selected:p.has("threadId")?older:null,messages:[]}});
  });
  await page.goto(`/ai?orgId=${orgId}`);
  await page.getByRole("button",{name:"Older chats"}).click();
  await page.getByRole("button",{name:older.title}).click();
  const composer = page.getByRole("textbox",{name:"Message",exact:true});
  await composer.fill("Save this older match question for later");
  outage = true;
  await page.reload();
  await expect(page.getByText(/Your unsent draft is still on this device/)).toBeVisible();
  await expect(page.getByRole("button",{name:"Retry",exact:true})).toBeVisible();
  outage = false;
  await page.getByRole("button",{name:"Retry",exact:true}).click();
  await expect(page.getByRole("heading",{name:older.title})).toBeVisible();
  await expect(composer).toHaveValue("Save this older match question for later");
});

test("a shared laptop changing accounts in another tab cannot send the first scout's draft as the next scout", async ({page,context}) => {
  await isolateUi(page,context);
  let identity = userId, accepted = 0, refused = 0;
  await page.route("**/api/agent?**", route => route.fulfill({ json: {
    orgId,userId:identity,role:"scout",threads:[],memories:[],skills:[],aiConnection:{configured:true},
  }}));
  await page.route("**/api/agent", async route => {
    const request = route.request();
    const changed = changedChatAccount(new Request(request.url(), {method:request.method(),headers:request.headers()}),identity);
    if (!changed) { accepted++; return route.fulfill({status:400,json:{error:"Unexpected write"}}); }
    refused++;
    return route.fulfill({status:changed.status,body:await changed.text(),headers:Object.fromEntries(changed.headers)});
  });
  await page.goto(`/ai?orgId=${orgId}`);
  const composer = page.getByRole("textbox",{name:"Message",exact:true});
  await composer.fill("Private pit question from the first scout");
  identity = "another-scout";
  await page.getByRole("button",{name:"Send",exact:true}).click();
  await expect(composer).toHaveValue("");
  expect([accepted,refused]).toEqual([0,1]);
  identity = userId;
  await page.reload();
  await expect(composer).toHaveValue("Private pit question from the first scout");
});

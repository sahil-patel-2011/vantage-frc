import { build } from "esbuild";
import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { accessible, orgId, userId, isolateUi } from "./fixture";

// Use the actual protected components, offline fixtures and a browser-only entry point.
// The production admin layout/auth gate is never replaced or weakened.
let bundle: string, css: string;
test.beforeAll(async () => {
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import Credits from './apps/web/app/admin/ai-credits/ai-credits-client';
    import Teams from './apps/web/app/admin/admin-client';
    import Members from './apps/web/app/team/team-admin-client';
    import Alumni from './apps/web/app/team/alumni/alumni-client';
    import Network from './apps/web/app/alumni-network/alumni-network-client';
    import {AccountDeleteDialog} from './apps/web/app/account/teams/lifecycle-dialogs';
    import {ConfirmProvider} from './apps/web/components/ui/confirm-dialog';
    import {ScoutingSharing} from './apps/web/app/scouting/scouting-sharing';
    import {SharedScoutObservations} from './apps/web/app/intel/shared-scout-observations';
    import {PredictionEvaluation} from './apps/web/app/strategy/prediction-evaluation';
    import './apps/web/app/system.css';
    const root=createRoot(document.getElementById('root'));
    const id=${JSON.stringify(orgId)};
    root.render(<ConfirmProvider>{location.pathname.includes('audience')?<ScoutingSharing orgId={id} platform/>:
      location.pathname.includes('alumni-network')?<Network orgHint=""/>:location.pathname.includes('alumni-directory')?<Alumni orgId={id}/>:
      location.pathname.includes('delete-account')?<AccountDeleteDialog email="fixture@example.test" onClose={()=>{}}/>:
      location.pathname.includes('shared-pit')?<SharedScoutObservations orgId={id} teamKey="frc254" eventKey="2027test"/>:
      location.pathname.includes('members')?<Members orgId={id}/>:location.pathname.includes('teams')?<Teams/>:
      location.pathname.includes('grades')?<PredictionEvaluation orgId={id}/>:<Credits/>}</ConfirmProvider>);`,
    },
    outfile: "fixture.js",
    bundle: true,
    jsx: "automatic",
    write: false,
    platform: "browser",
    loader: { ".woff2": "empty", ".svg": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "fixture-router",
        setup(builder) {
          builder.onResolve({ filter: /^next\/navigation$/ }, () => ({
            path: "router",
            namespace: "fixture",
          }));
          builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            contents:
              "export const useSearchParams=()=>new URLSearchParams(location.search); export const useRouter=()=>({});export const usePathname=()=>location.pathname;",
          }));
        },
      },
    ],
    absWorkingDir: resolve("."),
  });
  bundle = result.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
  css = result.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
});
test.beforeEach(async ({ page }) => {
  await page.route("**/__operator/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><meta name='viewport' content='width=device-width'><div id='root'></div>",
    }),
  );
});
test("permitted pit visits render their own fields without inventing match keys",async({page})=>{
  await page.route("**/api/scouting/shared?**",r=>r.fulfill({json:{rows:[],pitRows:[{sourceOrgId:orgId,sourceTeamNumber:971,
    schemaId:"pit",schemaVersion:2,eventKey:"2027test",confidence:"normal",payload:{elevator:true},fields:[{key:"elevator",label:"Has an elevator",type:"boolean"}]}]}}));
  await page.goto("/__operator/shared-pit");await page.addScriptTag({content:bundle});
  await page.getByText("Shared scouting from other teams",{exact:true}).click();
  const visits=page.getByRole("region",{name:"Shared pit observations"});
  await visits.locator("summary").click();await expect(visits.getByText("Has an elevator")).toBeVisible();
  await expect(visits.getByText("Yes",{exact:true})).toBeVisible();
});
for(const status of [401,403])test(`an alumni ${status} removes contacts and their default-team alias before an offline reopen`,async({page})=>{
  let state:"live"|"denied"|"unreachable"="live";
  await page.route("**/api/**",route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/api/me")return route.fulfill({json:{userId,orgId,role:"scout"}});
    if(path==="/api/team/discord")return route.fulfill({status:403,json:{error:"Owner only."}});
    if(state==="denied")return route.fulfill({status,json:{error:"Directory access ended."}});
    if(state==="unreachable")return route.fulfill({status:503,json:{error:"Unavailable."}});
    if(path==="/api/alumni-network")return route.fulfill({json:{status:"live",orgId,viewerId:userId,teamNumber:6925,profiles:[],mentorSlots:[],teamDirectory:[],
      summary:{totalAlumni:0,activeAlumni:0,mentorsAvailable:0,openMentorSlots:0,byFocusArea:[],byDecade:[]},computedAt:new Date().toISOString()}});
    return route.fulfill({json:{alumni:[{id:"fixture",fullName:"Fixture Graduate",email:"private@example.test",addedBy:userId,isMentor:false}],viewerId:userId}});
  });
  const keys=()=>page.evaluate(async()=>{
    if(!(await indexedDB.databases()).some(db=>db.name==="vantage-feature-cache"))return [];
    return new Promise<string[]>((resolve,reject)=>{
      const req=indexedDB.open("vantage-feature-cache");
      req.onerror=()=>reject(req.error);req.onsuccess=()=>{
        const db=req.result;const read=db.transaction("snapshots").objectStore("snapshots").getAllKeys();
        read.onsuccess=()=>{db.close();resolve(read.result.map(String));};read.onerror=()=>{db.close();reject(read.error);};
      };
    });
  });
  await page.goto("/__operator/alumni-network");await page.addScriptTag({content:bundle});
  await expect.poll(keys).toContain(`${userId}:alumni-network:_`);
  await page.goto("/__operator/alumni-directory");await page.addScriptTag({content:bundle});
  await expect(page.getByText("private@example.test")).toBeVisible();
  await expect.poll(keys).toContain(`${userId}:alumni:${orgId}`);
  state="unreachable";await page.reload();await page.addScriptTag({content:bundle});
  await expect(page.getByText("private@example.test")).toBeVisible();
  state="denied";await page.evaluate(()=>window.dispatchEvent(new Event("online")));
  await expect(page.getByText("Directory access ended.")).toBeVisible();await expect(page.getByText("private@example.test")).toHaveCount(0);
  await expect.poll(keys).toHaveLength(0);
  state="unreachable";await page.reload();await page.addScriptTag({content:bundle});
  await expect(page.getByText("Unavailable.",{exact:true})).toBeVisible();await expect(page.getByText("private@example.test")).toHaveCount(0);
});
test("the operator can pin a gift to one key and retry a failed confirmation without issuing another gift", async ({
  page,
}) => {
  const key = "33333333-3333-4333-8333-333333333333",
    attempts: { fundingKeyId: string; requestId: string; amountUsd: string }[] = [];
  await page.route("**/api/admin/organizations", (r) =>
    r.fulfill({ json: { organizations: [{ id: orgId, name: "Fixture team", teamNumber: 6925 }] } }),
  );
  await page.route("**/api/admin/ai-credits**", (r) => {
    if (r.request().method() === "POST") {
      attempts.push(r.request().postDataJSON());
      return attempts.length === 1
        ? r.fulfill({ status: 503, json: { error: "Could not confirm. Retry." } })
        : r.fulfill({ json: { amountUsd: 7.25 } });
    }
    return r.fulfill({
      json: {
        setupRequired: false,
        defaults: { amountUsd: 10, maxUsd: 1000, family: "claude" },
        families: [{ id: "claude", label: "Claude", models: [], payable: true }],
        pool: {
          ready: true,
          unlisted: [],
          keys: [{ id: key, family: "claude", label: "Competition fund", enabled: true, configured: true }],
        },
        gifts: [],
        legacyPromo: { active: false },
      },
    });
  });
  await page.goto(`/__operator/credits?give=1&team=${orgId}`);
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: bundle });
  const panel = page.getByRole("dialog");
  await panel.getByLabel("Amount (USD)").fill("7.25");
  await panel.getByLabel("Funding source").selectOption(key);
  await panel.getByRole("button", { name: "Give $7.25" }).click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await panel.getByRole("button", { name: "Give $7.25" }).click();
  await expect(panel).toHaveCount(0);
  expect(attempts[0]).toMatchObject({ fundingKeyId: key, amountUsd: "7.25" });
  expect(attempts[1]).toEqual(attempts[0]);
});
test("the operator can select one partner and revoke a scouting audience without publishing raw reports", async ({
  page,
}) => {
  let state = {
    audience: "private",
    enabled: false,
    recipientNumber: null as number | null,
    canManage: true,
  };
  await page.route("**/api/admin/scouting-audience**", (r) => {
    if (r.request().method() === "POST") {
      const b = r.request().postDataJSON();
      expect(b.orgId).toBe(orgId);
      state = {
        ...state,
        audience: b.audience,
        enabled: b.audience !== "private",
        recipientNumber: b.recipientNumber,
      };
    }
    return r.fulfill({ json: state });
  });
  await page.goto("/__operator/audience");
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: bundle });
  await page.getByRole("combobox").selectOption("team");
  await page.getByLabel("Partner FRC team number").fill("254");
  await page.getByRole("button", { name: "Save audience" }).click();
  await expect(page.getByText("Shared with Team 254 only.")).toBeVisible();
  await page.getByRole("combobox").selectOption("private");
  await page.getByRole("button", { name: "Save audience" }).click();
  await expect(page.getByText("Only this team can see its observations.")).toBeVisible();
});
test("browser desktop approval preserves the device code through an authenticator challenge", async ({
  page,
  context,
}) => {
  await isolateUi(page, context);
  await page.route("**/api/desktop/preview", (r) =>
    r.fulfill({ json: { status: "pending", machineName: "Fixture Mac" } }),
  );
  await page.route("**/api/desktop/approve", (r) => {
    const b = r.request().postDataJSON();
    expect(b.code).toBe("ABCD-EFGH");
    return b.factor === "123456"
      ? r.fulfill({ json: { success: true, machineName: "Fixture Mac" } })
      : r.fulfill({
          status: 403,
          json: { code: "authenticator_required", error: "Enter your authenticator code." },
        });
  });
  await page.goto("/desktop-link?code=ABCD-EFGH");
  await page.getByRole("button", { name: "Approve sign-in" }).click();
  await page.getByLabel("Authenticator or recovery code").fill("123456");
  await page.getByRole("button", { name: "Approve sign-in" }).click();
  await expect(page.getByRole("heading", { name: "Desktop approved" })).toBeVisible();
});
test("grades explain the exact score, winner and AI contribution from real returned rows", async ({
  page,
}) => {
  await page.route("**/api/strategy/evaluation?**", (r) =>
    r.fulfill({
      json: {
        models: [{modelVersion:"Even odds",matches:2,picks:0,accuracy:null,logLoss:Math.log(2),brier:.25}],
        scores: {
          models: [{ model: "OPR+ai", source: "team", matches: 1, mae: 1, exact: 0, brier: 0.16 },
            {model:"Public statistical model",source:"reference",matches:2,mae:5,exact:0,brier:.25,coverage:.75,intervals:4}],
          recent: [
            {
              source: "team",
              model: "OPR+ai",
              matchKey: "2027fixture_qm3",
              red: 75,
              blue: 71,
              actualRed: 76,
              actualBlue: 70,
              pRed: 0.6,
              correct: true,
              evidence: {
                explanation: "Eight posted matches.",
                ai: { used: true, redDelta: 1, blueDelta: 0, model: "test model" },
              },
            },
          ],
        },
      },
    }),
  );
  await page.goto("/__operator/grades");
  await page.addScriptTag({ content: bundle });
  await page.getByText("Model performance", { exact: true }).click();
  await expect(page.getByText(/No winner picks \(all 50\/50\)/)).toBeVisible();
  await expect(page.getByText(/75% of 4 alliance scores inside their predicted range/)).toBeVisible();
  await page.getByText("Recent calls and evidence", { exact: true }).click();
  await expect(page.getByText(/Called 75–71 · final 76–70/)).toBeVisible();
  await expect(page.getByText(/AI adjusted red by 1/)).toBeVisible();
});
test("team rename, cancellation and typed team deletion target only the selected organization", async ({
  page,
}) => {
  let name = "Robotics fixture",
    deleted = false;
  const writes: string[] = [];
  await page.route("**/api/admin/**", (r) => {
    const req = r.request();
    if (!req.url().includes("/organizations"))
      return r.fulfill({
        json: { gifts: [], families: [], canManage: false, audience: "private", enabled: false },
      });
    if (req.method() !== "GET") {
      const b = req.postDataJSON();
      expect(b.orgId).toBe(orgId);
      writes.push(req.method());
      if (req.method() === "PATCH") name = b.name;
      else {
        expect(b.confirm).toBe("6925");
        deleted = true;
      }
    }
    return r.fulfill({
      json: {
        organizations: deleted
          ? []
          : [
              {
                id: orgId,
                name,
                teamNumber: 6925,
                ownerEmail: "fixture@example.test",
                memberCount: 4,
                slug: "fixture",
              },
            ],
      },
    });
  });
  await page.goto(`/__operator/teams?team=${orgId}`);
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: bundle });
  await page.getByRole("button", { name: "Rename team" }).click();
  await page.getByLabel("Team name", { exact: true }).fill("Renamed team");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("heading", { name: /#6925 · Renamed team/ })).toBeVisible();
  await page.getByRole("button", { name: /Delete team/ }).click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(writes).toEqual(["PATCH"]);
  await page.getByRole("button", { name: /Delete team/ }).click();
  const confirm = page.getByRole("dialog", { name: /Delete Renamed team/ });
  await expect(confirm.getByRole("button", { name: "Delete team" })).toBeDisabled();
  await confirm.getByRole("textbox").fill("6925");
  await confirm.getByRole("button", { name: "Delete team" }).click();
  await expect(page.getByText(/Renamed team \(#6925\) is deleted/)).toBeVisible();
  expect(writes).toEqual(["PATCH", "DELETE"]);
});
test("an unnumbered team uses its name for deletion confirmation",async({page})=>{
  let deleted=false;
  await page.route("**/api/admin/**",route=>{
    if(route.request().url().includes("/organizations")){
      if(route.request().method()==="DELETE"){expect(route.request().postDataJSON()).toEqual({orgId,confirm:"Volunteer Crew"});deleted=true;}
      return route.fulfill({json:{organizations:deleted?[]:[{id:orgId,name:"Volunteer Crew",teamNumber:null,memberCount:1,ownerEmail:"fixture@example.test",slug:"fixture"}]}});
    }
    return route.fulfill({json:{gifts:[],families:[],canManage:false,audience:"private",enabled:false}});
  });
  await page.goto(`/__operator/teams?team=${orgId}`);await page.addScriptTag({content:bundle});
  await page.getByRole("button",{name:/Delete team/}).click();
  const confirm=page.getByRole("dialog",{name:"Delete Volunteer Crew?"});
  await confirm.getByRole("textbox").fill("null");await expect(confirm.getByRole("button",{name:"Delete team"})).toBeDisabled();
  await confirm.getByRole("textbox").fill("Volunteer Crew");await confirm.getByRole("button",{name:"Delete team"}).click();
  await expect(page.getByText("Volunteer Crew is deleted.")).toBeVisible();
});
test("account deletion only clears the confirmed account's drafts and never sends another sign-out",async({page})=>{
  let confirms=0,signouts=0;
  await page.route("**/api/auth/sign-out",r=>{signouts++;return r.fulfill({json:{}});});
  await page.route("**/api/account/delete",r=>{
    confirms++;expect(r.request().postDataJSON()).toEqual({confirm:"fixture@example.test"});
    return confirms===1?r.fulfill({status:200,body:"",contentType:"text/html"}):r.fulfill({json:{deleted:true,deletedUserId:userId}});
  });
  await page.goto("/__operator/delete-account");
  await page.evaluate(id=>{for(const owner of [id,"another-scout"])localStorage.setItem(`vantage.chat.v1:${owner}:team:draft:new:private`,"unsent");},userId);
  await page.addScriptTag({content:bundle});
  const dialog=page.getByRole("dialog");await dialog.getByRole("textbox").fill("fixture@example.test");
  const remove=dialog.getByRole("button",{name:"Delete my account"});await remove.click();await expect(dialog.getByRole("alert")).toContainText("Couldn’t confirm");
  const draft=(id:string)=>page.evaluate(id=>localStorage.getItem(`vantage.chat.v1:${id}:team:draft:new:private`),id);
  expect(await draft(userId)).toBe("unsent");await remove.click();
  await expect(dialog.getByRole("status")).toContainText("Your account is deleted");
  expect(await draft(userId)).toBeNull();expect(await draft("another-scout")).toBe("unsent");expect(signouts).toBe(0);
});
test("a local cleanup failure reports the account as deleted and does not offer to delete it twice",async({page})=>{
  let deletions=0;
  await page.addInitScript(()=>Object.defineProperty(window,"caches",{configurable:true,value:{keys:async()=>{throw new Error("Cache unavailable");}}}));
  await page.route("**/api/account/delete",route=>{deletions++;return route.fulfill({json:{deleted:true,deletedUserId:userId,next:"/__operator/signed-out"}});});
  await page.goto("/__operator/delete-account");await page.addScriptTag({content:bundle});
  const dialog=page.getByRole("dialog");await dialog.getByRole("textbox").fill("fixture@example.test");
  await dialog.getByRole("button",{name:"Delete my account"}).click();
  await expect(dialog.getByRole("status")).toContainText("Your account is deleted, but some downloaded data could not be cleared");
  await expect(dialog.getByRole("button",{name:"Delete my account"})).toHaveCount(0);
  await dialog.getByRole("button",{name:"Continue signed out"}).click();await expect(page).toHaveURL(/\/__operator\/signed-out$/);
  expect(deletions).toBe(1);
});
test("moving a member to alumni requires confirmation and leaves the rest of the roster intact", async ({
  page,
}) => {
  const scout = "44444444-4444-4444-8444-444444444444";
  let graduated = false;
  await page.route("**/api/**", (route) => {
    const req = route.request();
    if (!req.url().includes("/organizations/members"))
      return route.fulfill({ json: { invites: [], requests: [] } });
    if (req.method() === "PATCH") {
      expect(req.postDataJSON()).toEqual({ orgId, userId: scout, action: "graduate" });
      graduated = true;
    }
    return route.fulfill({
      json: {
        actorRole: "owner",
        actorUserId: "owner",
        members: [
          { userId: "owner", name: "Mentor", role: "owner", email: "owner@example.test" },
          ...(graduated
            ? []
            : [{ userId: scout, name: "Scout Alex", role: "scout", email: "scout@example.test" }]),
        ],
      },
    });
  });
  await page.goto("/__operator/members");
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: bundle });
  await page.getByTestId(`member-more-${scout}`).click();
  await page.getByRole("menuitem", { name: "Move to alumni" }).click();
  expect(graduated).toBe(false);
  await page.getByRole("dialog").getByRole("button", { name: "Move to alumni" }).click();
  await expect(page.getByText(/moved to the alumni directory/)).toBeVisible();
  await expect(page.getByTestId(`member-more-${scout}`)).toHaveCount(0);
});
test("iPhone is offered Home Screen installation rather than a Mac installer", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: process.env.PLAYWRIGHT_BASE_URL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
  });
  try {
    const page = await context.newPage();
    await page.goto("/desktop");
    await expect(page.getByRole("heading", { name: "Add Vantage to your Home Screen" })).toBeVisible();
    const manifest = await (await page.request.get("/manifest.webmanifest")).json();
    expect(manifest).toMatchObject({ start_url: "/dashboard", scope: "/", display: "standalone" });
  } finally {
    await context.close();
  }
});

for (const [width,theme] of [[390,"light"],[1440,"dark"]] as const) test(`programming steps and links stay readable at ${width}px ${theme}`,async({page,context})=>{
  await isolateUi(page,context,theme);await page.setViewportSize({width,height:900});
  await page.goto(`/team?tab=dev-setup&orgId=${orgId}`);
  const link=page.getByRole("link",{name:/brew\.sh/i}).first();
  await expect(link).toBeVisible({timeout:25_000});
  await accessible(page);
  await link.scrollIntoViewIfNeeded();
  await test.info().attach("guide-contrast",{contentType:"application/json",body:JSON.stringify(await link.evaluate(el=>{
    const out=[];for(let n:Element|null=el;n;n=n.parentElement){const s=getComputedStyle(n);out.push([n.tagName,n.className,s.color,s.opacity,s.backgroundColor,s.filter,s.animationName]);}return out;
  }))});
  await accessible(page,".ds-page");
});

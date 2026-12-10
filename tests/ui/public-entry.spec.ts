import { expect, test, type Page } from "@playwright/test";
import { addSessionCookies } from "../browser/session";
import { accessible, orgId, userId } from "./fixture";

// All writes stop at the browser. The dev-only session is used only for the
// protected onboarding page; public entry must work without any session.
const capabilities = { publicSignup: false, waitlistOnly: true, databaseConfigured: true, emailOtpAvailable: true,
  email2faEnforced: false, passwordSignInAvailable: false, googleSignInAvailable: false, emailOtpReason: null, passwordReason: null };
async function publicApis(page: Page, open = false) {
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/status") return route.fulfill({ json: { ...capabilities, publicSignup: open, waitlistOnly: !open } });
    if (path === "/api/auth/get-session") return route.fulfill({ contentType: "application/json", body: "null" });
    if (path === "/api/auth/email-2fa") return route.fulfill({ json: { authenticated: false } });
    if (path === "/api/waitlist") return route.fulfill({ json: { ok: true, status: "ready" } });
    return route.fulfill({ status: 503, json: { error: "Unavailable" } });
  });
}

for (const [width, theme] of [[390,"light"], [1280,"dark"]] as const) {
  test(`home, team signup and email sign-in at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await publicApis(page);
    await page.goto("/");
    const hero = page.getByRole("region", { name: "From the shop to the field." });
    await expect(hero.getByRole("figure", { name: "Dashboard walkthrough" })).toBeVisible();
    await accessible(page);
    await page.screenshot({ path: info.outputPath("home.png") });
    await hero.getByRole("link", { name: "Get started" }).click();
    await expect(page.getByRole("heading", { name: "Get started with Vantage." })).toBeVisible();
    await expect(page.getByRole("link", { name: /Join an existing team/ })).toHaveAttribute("href", "/join-team");
    await accessible(page);
    await page.screenshot({ path: info.outputPath("signup.png") });
    await page.getByRole("link", { name: /Join the team waitlist/ }).click();
    const form = page.getByTestId("waitlist-form");
    await form.getByLabel("Email", { exact: true }).fill("captain@example.test");
    await form.getByLabel("FRC team number").fill("254");
    await form.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(form.getByRole("alert")).toContainText("Agree to the Terms of Service");
    await expect(page.getByTestId("waitlist-success")).toHaveCount(0);
    for (const box of await form.getByRole("checkbox").all()) await box.check();
    await form.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(page.getByTestId("waitlist-success")).toContainText("captain@example.test");
    await page.goto("/register");
    await expect(page).toHaveURL(/\/signup$/);
    await page.getByRole("link", { name: /Join an existing team/ }).click();
    await page.getByRole("link", { name: "Continue with email" }).click();
    await expect(page).toHaveURL(/signin\?next=%2Fjoin-team/);
    const send = page.getByRole("button", { name: "Send code", exact: true });
    await send.click();
    const email = page.getByRole("textbox", { name: "Email", exact: true });
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await email.fill("scout@example.test");
    await accessible(page);
    await page.screenshot({ path: info.outputPath("signin.png") });
    await page.route("**/api/auth/email-otp/send-verification-otp", route => route.fulfill({ json: { success: true } }));
    await send.click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    const otp = page.getByRole("textbox", { name: "6-digit sign-in code" });
    await expect(otp).toHaveAttribute("autocomplete","one-time-code");
    await page.route("**/api/auth/sign-in/email-otp", route => route.fulfill({ json: { ok: true } }));
    await page.route("**/api/onboarding", route => route.fulfill({ json: { complete: false, accessStatus: "none" } }));
    await otp.fill("123456");
    await expect(page).toHaveURL(/\/join-team$/);
  });

  test(`onboarding restores an invited scout's steps and retries without losing answers at ${width}px`, async ({ page, context }, info) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await addSessionCookies(context, [{ name: "vantage-e2e-session", value: "authenticated", httpOnly: true }, { name: "vantage-e2e-profile", value: "incomplete" }]);
    await publicApis(page);
    const state = { userId, workspaceOrgId: orgId, workspaceOrgName: "Circuit Crew", lockedOrgName: "Circuit Crew",
      lockedTeamNumber: 254, preferredTeamNumber: 254, accessStatus: "invited", workspaceRole: "scout", complete: false,
      currentStep: "profile", firstName: null, lastName: null, dateOfBirth: null, gender: null, teamRole: null, primaryFocus: "competition" };
    let fail = true;
    await page.route("**/api/onboarding", route => {
      if (route.request().method() === "GET") return route.fulfill({ json: state });
      if (fail) { fail = false; return route.fulfill({ status: 503, json: { error: "Connection lost. Try again." } }); }
      const body = route.request().postDataJSON();
      return route.fulfill({ json: { ...state, ...body, currentStep: body.step === "profile" ? "preferences" : "complete", complete: body.step !== "profile", accessStatus: body.step === "profile" ? "invited" : "approved" } });
    });
    await page.goto("/onboarding");
    await expect(page.getByRole("heading", { name: "Join Circuit Crew." })).toBeVisible();
    const progress = page.getByRole("list", { name: "Onboarding progress" });
    await expect(progress.getByRole("listitem")).toHaveCount(2);
    await accessible(page);
    await page.screenshot({ path: info.outputPath("onboarding.png") });
    await page.getByLabel("First name").fill("Alex");
    await page.getByLabel("Last name").fill("Scout");
    await page.getByRole("radio", { name: /^Student/ }).check();
    await page.locator('input[type=date]').fill("2010-03-01");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Connection lost");
    await expect(page.getByLabel("First name")).toHaveValue("Alex");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Check and finish" })).toBeFocused();
    const terms = page.getByRole("checkbox", { name: /Terms of Service/ });
    await expect(terms).not.toBeChecked();
    await terms.check(); await page.getByRole("checkbox", { name: /Privacy Policy/ }).check();
    await page.getByRole("button", { name: /^Join / }).click();
    await expect(page.getByRole("heading", { name: "You're in." })).toBeVisible();
  });
}

test("open registration sends a new team to a request, never a join code", async ({ page }) => {
  await publicApis(page, true);
  await page.goto("/sign-up");
  await page.getByRole("link", { name: /Request a new team/ }).click();
  await expect(page).toHaveURL(/next=%2Fclaim/);
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  await page.route("**/api/auth/email-otp/send-verification-otp", route => route.fulfill({ json: { success: true } }));
  await page.route("**/api/auth/sign-in/email-otp", route => route.fulfill({ json: { ok: true } }));
  await page.route("**/api/onboarding", route => route.fulfill({ json: { complete: false, accessStatus: "none" } }));
  await page.route("**/claim", route => route.fulfill({ contentType: "text/html", body: "<title>Requested destination</title>" }));
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("mentor@example.test");
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByRole("textbox", { name: "6-digit sign-in code" }).fill("123456");
  await expect(page).toHaveURL(/\/claim$/);
  await page.goto("/#waitlist");
  await expect(page.getByRole("heading", { name: "Team signup is open." })).toBeVisible();
  await expect(page.getByTestId("waitlist-form")).toHaveCount(0);
});

test("second factor keeps the desktop return destination and does not offer enrollment", async ({ page }) => {
  await publicApis(page);
  const actions: string[] = [];
  await page.route("**/api/auth/email-2fa", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { authenticated: true, requiresVerification: true, emailHint: "s***@example.test" } });
    actions.push(route.request().postDataJSON().action);
    return route.fulfill({ json: { ok: true, expiresInSeconds: 300 } });
  });
  await page.route("**/api/onboarding", route => route.fulfill({ json: { complete: true, accessStatus: "approved" } }));
  const next = "/desktop-link?code=ABCD1234";
  await page.route("**/desktop-link?**", route => route.fulfill({ contentType: "text/html", body: "<title>Desktop approval destination</title>" }));
  await page.goto(`/signin?next=${encodeURIComponent(next)}`);
  const code = page.getByRole("textbox", { name: "6-digit sign-in code" });
  await expect(code).toBeVisible();
  await expect(page.getByRole("link", { name: "Get started" })).toHaveCount(0);
  await code.fill("123456");
  await expect(page).toHaveURL(next);
  expect(actions).toEqual(["request", "verify"]);
});

test("small-screen menu keeps sign-in reachable and a signed-in visitor gets Home", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 690 });
  await publicApis(page);
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await menu.click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await accessible(page);
  await page.route("**/api/auth/get-session", route => route.fulfill({ json: { user: { id: userId, email: "member@example.test", emailVerified: true } } }));
  await page.reload();
  const hero = page.getByRole("region", { name: "From the shop to the field." });
  await expect(hero.getByRole("link", { name: "Open your team" })).toHaveAttribute("href", "/dashboard");
  await expect(hero.getByRole("link", { name: "Get started" })).toHaveCount(0);
});

test("a shared team link survives email sign-in and reload without sending its PIN in any URL", async ({ page }) => {
  await publicApis(page);
  let verified = false, joins = 0;
  const outbound: string[] = [];
  page.on("request", r => { const url = new URL(r.url()); outbound.push(url.pathname + url.search); });
  await page.route("**/api/auth/get-session", route => route.fulfill({ contentType: "application/json",
    body: JSON.stringify(verified ? { user: { id: userId, email: "member@example.test", emailVerified: true } } : null) }));
  await page.route("**/api/auth/email-otp/send-verification-otp", route => route.fulfill({ json: { success: true } }));
  await page.route("**/api/auth/sign-in/email-otp", route => { verified = true; return route.fulfill({ json: { ok: true } }); });
  await page.route("**/api/onboarding", route => route.fulfill({ json: { complete: false, accessStatus: "none" } }));
  await page.route("**/api/teams/join", route => {
    joins++;
    expect(route.request().postDataJSON()).toEqual({ teamNumber: 254, pin: "007829", email: "member@example.test" });
    return route.fulfill({ json: { alreadyMember: true, orgId, teamNumber: 254, orgName: "Circuit Crew" } });
  });
  await page.goto("/join-team#team=254&code=007829");
  await expect(page).toHaveURL(/\/join-team\?resume=[\da-f-]+$/);
  await page.reload();
  await page.getByRole("link", { name: "Continue with email" }).click();
  await expect(page.getByRole("link", { name: "Get started" })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("member@example.test");
  await page.getByRole("button", { name: "Send code", exact: true }).click();
  await page.getByRole("textbox", { name: "6-digit sign-in code" }).fill("123456");
  await expect(page.getByPlaceholder("Six numbers")).toHaveValue("007829");
  await expect(page.getByPlaceholder("e.g. 6925")).toHaveValue("254");
  await page.reload(); await expect(page.getByPlaceholder("Six numbers")).toHaveValue("007829");
  expect(joins).toBe(0);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("link", { name: "Open Home" })).toBeVisible();
  expect(joins).toBe(1);
  expect(outbound.some(url => url.includes("007829"))).toBe(false);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("007829");
});

test("waitlist intent uses one tab stop, both arrows and retains entered details", async ({ page }) => {
  await publicApis(page); await page.goto("/#waitlist");
  const group = page.getByRole("radiogroup", { name: "What do you need?" });
  const setup = group.getByRole("radio", { name: "Set up my team" });
  const member = group.getByRole("radio", { name: "Already on Vantage" });
  await page.getByTestId("waitlist-form").getByLabel("Email", { exact: true }).fill("mentor@example.test");
  await page.keyboard.press("Shift+Tab"); await expect(setup).toBeFocused();
  await page.keyboard.press("ArrowRight"); await expect(member).toBeChecked(); await expect(member).toBeFocused();
  await page.keyboard.press("Tab"); await expect(page.getByRole("link",{name:"Join with a team code"})).toBeFocused();
  await page.keyboard.press("Shift+Tab"); await page.keyboard.press("ArrowLeft");
  await expect(setup).toBeChecked(); await expect(setup).toBeFocused();
  await page.keyboard.press("Tab");
  const email = page.getByTestId("waitlist-form").getByLabel("Email", { exact: true });
  await expect(email).toBeFocused(); await expect(email).toHaveValue("mentor@example.test");
  await accessible(page, "#waitlist");
  await page.route("**/api/waitlist", r => r.fulfill({ json: { ok: true, delivery: "email" } }));
  const form = page.getByTestId("waitlist-form");
  await form.getByLabel("FRC team number").fill("254");
  for (const box of await form.getByRole("checkbox").all()) await box.check();
  await form.getByRole("button", {name:"Join the waitlist"}).click();
  await expect(page.getByTestId("waitlist-success")).toContainText("Your request was emailed.");
  await expect(page.getByTestId("waitlist-success")).not.toContainText("We kept the details");
});

test("pairing from a signed-out desktop stays on the sign-in task and preserves recovery", async ({ page }) => {
  await publicApis(page);
  const next = "/desktop-link?code=ABCD1234";
  await page.goto(`/signin?next=${encodeURIComponent(next)}`);
  await expect(page.getByRole("textbox", { name: "Email", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Get started" })).toHaveCount(0);
  const recovery = page.getByRole("link", { name: /Recover your account/ });
  expect(new URL((await recovery.getAttribute("href"))!, page.url()).searchParams.get("next")).toBe(next);
});

test("closed signup keeps a saved profile out of claim, but still lets a platform admin open the form", async ({ page, context }) => {
  await addSessionCookies(context, [{ name:"vantage-e2e-session",value:"authenticated" },{ name:"vantage-e2e-profile",value:"incomplete" }]);
  await publicApis(page);
  let platformAdmin = false;
  await page.route("**/api/me**", r => r.fulfill({ json: { userId, authenticated: true, platformAdmin, memberships: [] } }));
  await page.route("**/api/onboarding", r => r.fulfill({ json: {
    userId, complete:true, currentStep:"complete", accessStatus:"none", preferredTeamNumber:254, workspaceMissing:true,
    publicSignupOpen:false, teamRequest:null, bannedTeams:[], firstName:"Avery", lastName:"Scout", primaryFocus:"competition",
  } }));
  await page.goto("/onboarding?next=%2Fclaim");
  await expect(page.getByRole("main")).toContainText("No new-team request was sent.");
  await expect(page.getByRole("main").getByRole("link",{name:"Join the waitlist", exact:true})).toHaveAttribute("href","/#waitlist");
  await page.goto("/claim");
  await expect(page.getByRole("heading",{name:"New team registration is closed"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Request this team"})).toHaveCount(0);
  platformAdmin = true; await page.reload();
  await expect(page.getByRole("button",{name:"Request this team"})).toBeVisible();
});

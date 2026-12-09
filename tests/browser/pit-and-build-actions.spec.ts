import { expect, test } from "@playwright/test";
import { signInFixture } from "./session";

const orgId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const eventKey = "2026practice";

function session(role: "member" | "owner") {
  return { authenticated: true, userId, orgId, teamNumber: 6925, role, memberships: [{ orgId, role }] };
}

test.beforeEach(async ({ context, page }) => {
  await signInFixture(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me") return route.fulfill({ json: session("member") });
    return route.fulfill({ json: {} });
  });
});

for (const canSetEvent of [false, true]) {
  test(`ended event has one picker, ${canSetEvent ? "on the card for a manager" : "in More for a member"}`, async ({ page }) => {
    if (canSetEvent) await page.route("**/api/me**", route => route.fulfill({ json: session("owner") }));
    await page.route("**/api/context/event?**", route => route.fulfill({ json: { events: [], activeEventKey: eventKey, canSetEvent } }));
    await page.route("**/api/command?**", route => route.fulfill({ json: {
      status: "live", orgId, eventKey, eventName: "Practice", eventOver: true, canSetEvent, tbaConfigured: true,
      computedAt: new Date().toISOString(), matches: [], links: {}, coverage: {}, scoutQueue: [],
      prediction: { status: "empty" }, record: { status: "empty" }, briefs: [], pitFlags: [],
    } }));
    await page.goto(`/competition?tab=command&orgId=${orgId}`);
    const toolbar = page.getByRole("toolbar", { name: "Event day" });
    await expect(toolbar.getByRole("button", { name: /Refresh/ })).toBeVisible();
    if (canSetEvent) {
      await expect(toolbar.locator("button").filter({ hasText: "Set active event" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Set active event" })).toHaveCount(1);
    } else {
      await toolbar.locator("summary").press("Enter");
      await expect(toolbar.getByRole("button", { name: "Browse events" })).toBeVisible();
      await expect.poll(() => toolbar.locator(".page-options-panel").evaluate(el => {
        const { left, right } = el.getBoundingClientRect();
        return left >= 0 && right <= document.documentElement.clientWidth;
      })).toBe(true);
      await expect(page.getByRole("button", { name: "Set active event" })).toHaveCount(0);
    }
    await expect(toolbar.getByRole("button", { name: "Copy share link" })).toBeVisible();
    await page.getByRole("button", { name: canSetEvent ? "Set active event" : "Browse events" }).click();
    const picker = page.getByRole("dialog", { name: "Competition events" });
    await expect(picker).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    if (!canSetEvent) {
      await page.keyboard.press("Escape");
      await expect(toolbar.locator("summary")).toBeFocused();
    }
  });
}

test("the next checklist resumes its actual run; a different match still accepts keyboard entry", async ({ page }) => {
  let starts = 0;
  await page.route("**/api/match-checklist**", route => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toMatchObject({ action: "start-run", matchLabel: "Practice 8", teamNumber: 254 });
      starts++;
      return route.fulfill({ status: 409, json: { error: "Try that entry again." } });
    }
    return route.fulfill({ json: {
      status: "live", orgId, teamNumber: 6925, activeEventKey: eventKey, activeEventName: "Practice",
      summary: { totalRuns: 1, openRuns: 1, completedRuns: 0 },
      upcomingMatches: [1, 2].map(n => ({ matchKey: `${eventKey}_qm${n}`, eventKey, label: `Qual ${n}`, bumperColor: "blue" })),
      runs: [{ id: "run-one", matchLabel: "Qual 1", eventKey, teamNumber: 6925, allDone: false,
        startedAt: new Date().toISOString(), items: [{ key: "code", label: "Code loaded", done: false }] }],
    } });
  });
  await page.goto(`/competition?tab=match-checklist&orgId=${orgId}`);
  await page.getByRole("link", { name: "Continue checklist for Qual 1" }).press("Enter");
  await expect(page.getByRole("article", { name: "Qual 1" })).toBeFocused();
  await expect(page.getByRole("button", { name: /Code loaded/ })).toHaveAttribute("aria-pressed", "false");
  expect(starts).toBe(0);
  await page.locator("summary").filter({ hasText: "Different match or robot" }).press("Enter");
  await expect(page.getByRole("button", { name: "Qual 2" })).toBeVisible();
  const manual = page.locator(".mcl-start-manual");
  await manual.getByRole("textbox").fill("Practice 8");
  await manual.getByRole("spinbutton").fill("254");
  await manual.getByRole("textbox").press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Try that entry again." })).toBeVisible();
  await expect(manual.getByRole("textbox")).toHaveValue("Practice 8");
  expect(starts).toBe(1);
});

test("first pack has one registration form; existing packs lead with logging and retain a refused measurement", async ({ page }) => {
  let hasPack = false;
  await page.route("**/api/batteries**", route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      if (body.action === "create_pack") {
        expect(body).toMatchObject({ orgId, label: "B-01" });
        hasPack = true;
        return route.fulfill({ json: {} });
      }
      expect(body).toMatchObject({ action: "log_event", batteryId: "pack", kind: "resistance_test", internalResistanceMohm: "12" });
      return route.fulfill({ status: 409, json: { error: "Reading not saved." } });
    }
    return route.fulfill({ json: {
      status: "ready", context: { orgId, teamNumber: 6925, role: "member" }, logs: [], rotation: [],
      packs: hasPack ? [{ id: "pack", label: "B-01", assignment: "", status: "active", cycleCount: 0,
        health: { status: "good", score: null, reasons: [] }, readiness: { ready: false, reasons: [] }, cartSlot: { kind: "parked" } }] : [],
      summary: { active: Number(hasPack), competitionReady: 0, needAttention: Number(hasPack), cartReady: 0, cartCooling: 0 },
    } });
  });
  await page.goto(`/build?tab=batteries&orgId=${orgId}`);
  const add = page.getByRole("form", { name: "Add a battery" });
  await expect(add).toBeVisible();
  await expect(page.getByRole("link", { name: "Add a battery" })).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Log an event" })).toHaveCount(0);
  await add.getByLabel("Label", { exact: true }).fill("B-01");
  await add.getByLabel("Label", { exact: true }).press("Enter");
  const log = page.getByRole("form", { name: "Log an event" });
  await expect(log.getByRole("button", { name: "Log event" })).toBeEnabled();
  await expect(add).toBeHidden();
  await expect(page.getByRole("button", { name: "Mark charged" })).toBeVisible();
  await page.getByTestId("battery-more:pack").press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: /Delete/ })).toHaveCount(0);
  await page.getByRole("menuitem", { name: /Log IR test/ }).press("Enter");
  const reading = log.getByLabel("Resistance (mΩ)", { exact: true });
  await expect(reading).toBeFocused();
  await reading.fill("12");
  await reading.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Reading not saved." })).toBeVisible();
  await expect(reading).toHaveValue("12");
  await page.locator("summary").filter({ hasText: "Add a battery" }).press("Enter");
  await expect(add.getByLabel("Label", { exact: true })).toBeVisible();
});

test("failure notes link to the scored entry and show one battery link for multiple signals", async ({ page }) => {
  const failure = { id: "failure-one", title: "Intake belt slipped", subsystemName: "Intake", context: "pit", status: "open",
    occurrence: 3, severity: 5, detection: 4, recordedBy: "another-member" };
  const evaluation = { failure, rpn: 60, level: "moderate", active: true, needsFix: true };
  await page.route("**/api/fmea**", route => route.fulfill({ json: {
    status: "live", orgId, userId, role: "member", seasonYear: 2026, seasons: [2026, 2025],
    subsystems: [], inspectionItems: [], inventoryItems: [], evaluations: [evaluation],
    summary: { total: 1, active: 1, byLevel: { critical: 0, high: 0, moderate: 1, low: 0 }, highestRpn: 60,
      needsFix: [evaluation], bySubsystem: [], topFailures: [evaluation] },
    batterySignals: ["No ready pack", "Rotation is thin"].map(title => ({
      id: title, title, likelihood: 3, impact: 4, category: "technical", detail: title, href: `/batteries?orgId=${orgId}`,
    })),
  } }));
  await page.goto(`/build?tab=fmea&orgId=${orgId}`);
  const notes = page.locator(".fmea-page");
  await expect(notes.getByRole("combobox", { name: "Season" })).toBeVisible();
  await expect(notes.getByRole("heading", { name: "Next actions" })).toHaveCount(0);
  await expect(notes.getByRole("form", { name: "Log a failure" }).getByRole("button", { name: "Save failure" })).toBeVisible();
  await expect(notes.getByRole("link", { name: "Open Batteries" })).toHaveCount(1);
  await notes.getByRole("link", { name: failure.title }).press("Enter");
  const record = notes.getByRole("article", { name: failure.title });
  await expect(record).toBeFocused();
  await expect(record.getByRole("combobox", { name: "Status" })).toBeEnabled();
  await expect(record.getByRole("button", { name: /Delete/ })).toHaveCount(0);
  await notes.locator("summary").filter({ hasText: "Related work" }).press("Enter");
  await expect(notes.getByRole("link", { name: "CAD", exact: true })).toBeVisible();
  await expect(notes.getByRole("link", { name: /^Batteries$/ })).toHaveCount(0);
});

import { expect, test } from "@playwright/test";
import { signInFixture } from "./session";

// Browser-only fixture: no database, TBA request, model run, or production team needed.
const orgId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const eventKey = "2027practice";
const matchKey = `${eventKey}_qm1`;
const schema = {
  id: "33333333-3333-4333-8333-333333333333", orgId, type: "match", year: 2027, version: 1,
  definition: { title: "Placement practice", fields: [{ key: "placements_made", label: "Successful placements", type: "counter" }] },
};

test.beforeEach(async ({ context, page }) => {
  await signInFixture(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ json: body });
    switch (url.pathname) {
      case "/api/me": return json({ authenticated: true, userId, orgId, role: "owner", teamNumber: 6925, memberships: [{ orgId, role: "owner" }] });
      case "/api/dashboards": return json({
        role: "owner", active: { id: "practice-board", name: "Practice", scope: "personal", isDefault: false,
          layout: [{ i: "calendar", type: "calendar_today", x: 0, y: 0, w: 6, h: 2 }] },
        widgets: { calendar_today: { status: "live", data: { items: [{ title: "Drive practice", startsAt: "2027-01-15T16:00:00Z" }] } } },
        context: { tbaConfigured: true, hasScoutingSchemas: true },
      });
      case "/api/scouting/bootstrap": return json({ orgId, eventKey, eventName: "Practice fixture", schemas: [schema], assignments: [], recentEntries: [], scouted: [],
        scoutIdentity: { userId, displayName: "Fixture scout" },
        matches: [{ matchKey, compLevel: "qm", matchNumber: 1, matchTime: new Date(Date.now() + 60_000).toISOString(),
          redAlliance: { teamKeys: ["frc1", "frc2", "frc3"] }, blueAlliance: { teamKeys: ["frc4", "frc5", "frc6"] } }],
      });
      case "/api/scouting/stations": {
        if (route.request().method() === "GET") return json({ orgId, eventKey, scouted: [{ matchKey, teamKey: "frc2" }],
          active: [{ matchKey, teamKey: "frc1", remainingMs: 65_000 }] });
        const body = route.request().postDataJSON();
        return json(body.action === "release" ? { status: "released" } :
          body.duplicate ? { status: "claimed" } : { status: "conflict", reason: "active" });
      }
      default: return json({});
    }
  });
});

test("drop a calendar card onto the bar without moving it; keep the choice after reload", async ({ page }) => {
  await page.goto(`/dashboard?orgId=${orgId}`);
  await page.getByTestId("dash-customize").click();
  const grip = page.getByTestId("dash-drag-handle").first();
  await grip.scrollIntoViewIfNeeded();
  const box = (await grip.boundingBox())!;
  await page.mouse.move(box.x + 12, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 16, box.y + 34, { steps: 4 });
  const slot = page.locator('[data-phone-dock-slot="4"]');
  await expect(slot).toBeVisible();
  const dest = (await slot.boundingBox())!;
  await page.mouse.move(dest.x + 5, dest.y + 10, { steps: 8 });
  await page.mouse.up();
  const editor = page.getByRole("dialog", { name: "Edit bottom bar" });
  await expect(editor.getByRole("button", { name: "Position 5: Team calendar" })).toBeVisible();
  await editor.getByRole("button", { name: "Save bar" }).click();
  await expect(editor).toHaveCount(0);
  await page.getByTestId("dash-edit-cancel").click();
  await page.reload();
  const calendar = page.getByTestId("soft-island").getByRole("link", { name: "Team calendar" });
  await expect(calendar).toHaveAttribute("href", `/team?tab=calendar&orgId=${orgId}`);
  await expect(page.getByTestId("dash-grid-item")).toHaveCount(1);
  // Business no longer fits in this member's bar, but is still one menu away.
  await expect(page.getByTestId("soft-island").getByRole("link", { name: "Business" })).toHaveCount(0);
  const menuButton = page.getByRole("button", { name: "Open menu and search" });
  await menuButton.click();
  const menu = page.getByRole("dialog", { name: "Menu and search" });
  await expect(menu).toBeFocused();
  await expect(menu.getByRole("link", { name: "Business", exact: true })).toHaveAttribute("href", `/business?orgId=${orgId}`);
  await page.keyboard.press("Escape");
  await expect(menuButton).toBeFocused();
  await calendar.click();
  await expect(calendar).toHaveAttribute("aria-current", "page");
});

test("event numbers and per-scout detail do not require AI; analysis runs only on demand", async ({ page }) => {
  let runs = 0, matchReports = 2;
  await page.route("**/api/scouting/summary?**", route => route.fulfill({ json: {
    orgId, eventKey, eventName: "Practice fixture", canLead: true,
    totals: { robots: 1, robotMatches: 1, reports: matchReports },
    match: { playedRobots: 6, playedScouted: 1, upcomingUnassigned: 4 },
    pit: { reports: 0, visited: 0, total: 6 },
    contributors: [{ userId, name: "Fixture scout", matchReports, pitReports: 0, targets: [{ teamKey: "frc3", robotMatches: 1, pitReports: 0 }] }],
    questions: [], placements: [],
  } }));
  await page.route("**/api/ai-insights", async route => {
    expect(route.request().postDataJSON()).toEqual({ orgId, eventKey, kind: "scouting_analytics", mode: "ai" });
    runs++;
    if (runs === 1) return route.fulfill({ status: 403, json: { error: "AI spending is off for this team." } });
    return route.fulfill({ json: { source: "ai", text: "Two reports cover one robot-match." } });
  });
  await page.goto(`/scout/teams?orgId=${orgId}&eventKey=${eventKey}&sub=analytics`);
  const analytics = page.getByRole("region", { name: "Event analytics" });
  await expect(analytics.getByRole("heading", { name: "Scouting at Practice fixture" })).toBeVisible();
  await analytics.locator("summary").filter({ hasText: "Fixture scout" }).click();
  await expect(analytics.getByText("Team 3", { exact: true })).toBeVisible();
  expect(runs).toBe(0);
  await analytics.getByRole("button", { name: "Analyze" }).click();
  await expect(analytics.getByText("AI spending is off for this team.")).toBeVisible();
  await expect(analytics.getByText("Robots watched")).toBeVisible();
  await analytics.getByRole("button", { name: "Analyze" }).click();
  await expect(analytics.getByText("Two reports cover one robot-match.")).toBeVisible();
  matchReports = 3;
  await page.evaluate(id => window.dispatchEvent(new CustomEvent("vantage:team-data-changed", {
    detail: { orgId: id, kind: "scouting" },
  })), orgId);
  await expect(analytics.locator("summary").filter({ hasText: "Fixture scout" })).toContainText("3 match");
  expect(runs).toBe(2);
});

test("covered stations stay selectable; another observer explicitly opts in", async ({ page }) => {
  await page.goto(`/scout/match?orgId=${orgId}&eventKey=${eventKey}`);
  const active = page.getByRole("button", { name: /Scout team 1,.*Currently scouting/ });
  await expect(active).toBeEnabled();
  await expect(page.getByRole("button", { name: /Scout team 2,.*Already scouted/ })).toBeEnabled();
  await expect(page.getByRole("button", { name: /Scout team 3,.*Recommended/ })).toBeEnabled();
  await active.click();
  await expect(page.getByText("Another scout is watching this robot now.", { exact: false })).toBeVisible();
  const override = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/api/scouting/stations") &&
    req.postDataJSON()?.action === "open" && req.postDataJSON()?.duplicate === true);
  await page.getByRole("button", { name: "Scout anyway" }).click();
  await override;
  await expect(page.getByRole("region", { name: "Check scouting coverage" })).toHaveCount(0);
});

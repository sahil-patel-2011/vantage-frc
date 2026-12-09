import { expect, test, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signInAs } from "./session";

const orgId = "6925a000-0000-4000-8000-000000000001";
test.use({ actionTimeout: 15_000 });
for (const width of [1440, 390]) test(`explicit cards resize, undo, save, reload and reset in Settings at ${width}px`, async ({ page, context }, info) => {
  test.setTimeout(120_000);
  expect(await signInAs(context, "owner")).toBe(true);
  const initial = await (await context.request.get(`/api/dashboards?orgId=${orgId}`)).json();
  const create = await context.request.post("/api/dashboards", { data: { orgId, action: "create", name: `Editor regression ${Date.now()}`, layout: [], activate: true } });
  expect(create.ok()).toBe(true); const board = await create.json();
  let rejectSave = false, rejectHome = false;
  const pendingReads = new Set<Promise<void>>();
  try {
    await page.setViewportSize({ width, height: 900 });
    const handleDashboard = async (route: Route) => {
      if (route.request().method() === "POST") {
        if (rejectSave) return route.fulfill({ status: 503, json: { error: "Could not save right now." } });
        return route.continue();
      }
      if (rejectHome && new URL(route.request().url()).searchParams.get("mode") === "home") return route.fulfill({ status: 503, json: { error: "Refresh unavailable." } });
      const response = await route.fetch(); const body = await response.json();
      if (body.context) body.context = { ...body.context, setupRequired: true, eventKey: null, eventName: null, dataSourceHealth: null };
      if (body.widgets?.prediction_summary) body.widgets.prediction_summary = { type: "prediction_summary", status: "setup_required", message: "Choose an event to see predictions." };
      await route.fulfill({ response, json: body });
    };
    await page.route("**/api/dashboards*", route => {
      const read = handleDashboard(route);
      pendingReads.add(read);
      return read.finally(() => pendingReads.delete(read));
    });
    await page.goto(`/dashboard?orgId=${orgId}`);
    await page.getByTestId("dash-customize").click();
    await page.getByTestId("dash-open-library").click();
    await page.getByTestId("dash-widget-search").fill("Prediction");
    await page.getByTestId("dash-library-prediction_summary").click();
    if (width >= 720) await page.getByRole("dialog", { name: "Add widgets" }).getByRole("button", { name: "Close dialog" }).click();
    const card = page.locator('[data-widget-type="prediction_summary"]');
    const handle = card.getByRole("button", { name: "Arrange Prediction" });
    const inspector = page.getByRole("dialog", { name: "Arrange Prediction" });
    await expect(card).toBeVisible();
    await handle.click();
    await expect(inspector.getByRole("button", { name: "Medium" })).toHaveAttribute("aria-pressed", "true");
    const hit = (await handle.boundingBox())!;
    expect(Math.min(hit.width, hit.height)).toBeGreaterThanOrEqual(44);
    expect(await inspector.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath(`card-options-${width}.png`), fullPage: false });
    await page.keyboard.press("Escape");
    await expect(handle).toBeFocused();
    await handle.press("Enter");
    for (const size of ["Small", "Medium", "Large", "Extra large"]) {
      const option = inspector.getByRole("button", { name: size, exact: true });
      await option.click();
      await expect(option).toHaveAttribute("aria-pressed", "true");
    }
    await inspector.getByRole("button", { name: "Default size" }).click();
    await expect(inspector.getByRole("button", { name: "Medium" })).toHaveAttribute("aria-pressed", "true");
    await inspector.getByRole("button", { name: "Large", exact: true }).click();
    await page.keyboard.press("Escape");
    await page.getByTestId("dash-edit-more").click();
    await page.getByTestId("dash-undo").click();
    await handle.click();
    await expect(inspector.getByRole("button", { name: "Medium" })).toHaveAttribute("aria-pressed", "true");
    await inspector.getByRole("button", { name: "Large", exact: true }).click();
    await page.keyboard.press("Escape");
    rejectSave = true;
    await page.getByTestId("dash-edit-done").click();
    await expect(page.getByText("Could not save right now.", { exact: true })).toBeVisible();
    await expect(page.getByTestId("dash-edit-toolbar")).toBeVisible();
    await expect(card).toBeVisible();
    rejectSave = false; rejectHome = true;
    const saved = page.waitForResponse(response => response.url().endsWith("/api/dashboards") && response.request().method() === "POST");
    await page.getByTestId("dash-edit-done").click(); expect((await saved).ok()).toBe(true);
    await expect(page.getByText("Home saved.", { exact: true })).toBeVisible();
    await expect(card).toBeVisible();
    expect((await (await context.request.get(`/api/dashboards?orgId=${orgId}`)).json()).active.layout[0]).toMatchObject({ type: "prediction_summary", w: 6, config: { alwaysShow: true, fixedSize: true } });
    // The saved device copy must also contain the newest layout when a cold refresh fails.
    await page.reload(); await expect(card).toBeVisible();
    rejectHome = false;
    await page.reload(); await expect(card).toBeVisible();
    if (width === 1440) expect((await card.boundingBox())!.width).toBeLessThan(650);
    await page.screenshot({ path: info.outputPath(`saved-card-${width}.png`), fullPage: false });
    await page.getByTestId("dash-customize").click();
    await handle.click();
    await inspector.getByRole("button", { name: "Remove from board" }).click();
    await expect(card).toHaveCount(0);
    await page.getByTestId("dash-toast-undo").click(); await expect(card).toBeVisible();
    await page.getByTestId("dash-edit-cancel").click();
    await page.goto(`/account?tab=appearance&orgId=${orgId}`);
    await page.getByRole("button", { name: "Reset Home to default", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Reset Home to default?", exact: true });
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    expect((await (await context.request.get(`/api/dashboards?orgId=${orgId}`)).json()).active.layout).toHaveLength(1);
    await page.getByRole("button", { name: "Reset Home to default", exact: true }).click();
    rejectSave = true;
    await dialog.getByRole("button", { name: "Reset Home", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("Could not save right now.");
    expect((await (await context.request.get(`/api/dashboards?orgId=${orgId}`)).json()).active.layout).toHaveLength(1);
    rejectSave = false;
    await dialog.getByRole("button", { name: "Reset Home", exact: true }).click();
    await expect(page.getByText("Home reset.")).toBeVisible();
    const reset = await (await context.request.get(`/api/dashboards?orgId=${orgId}`)).json();
    expect(reset.active.id).toBe(board.id);
    expect(reset.active.layout.some((item: { type: string }) => item.type === "team_todos")).toBe(true);
    expect(reset.active.layout).not.toHaveLength(1);
    rejectHome = true;
    await page.getByRole("link", { name: "Open Home", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/dashboard\\?orgId=${orgId}`));
    await page.reload(); await expect(page.getByTestId("home-tasks")).toBeVisible();
    await expect(card).toHaveCount(0);
    rejectHome = false;
    const refreshed = page.waitForResponse(response => new URL(response.url()).pathname === "/api/dashboards" && new URL(response.url()).searchParams.get("mode") === "home" && response.request().method() === "GET");
    await page.reload(); await expect(page.getByTestId("home-tasks")).toBeVisible();
    expect((await refreshed).ok()).toBe(true);
    await page.screenshot({ path: info.outputPath(`reset-home-${width}.png`), fullPage: false });
  } finally {
    // A cached card can render before its refresh has finished. Finish the
    // actual read before removing interception or Playwright handles it twice.
    while (pendingReads.size) await Promise.all([...pendingReads]);
    await page.unrouteAll({ behavior: "wait" });
    await context.request.delete("/api/dashboards", { data: { orgId, id: board.id } });
    if (initial.active.id) await context.request.post("/api/dashboards", { data: { orgId, id: initial.active.id, action: "activate" } });
  }
});

test("reset cannot claim success for a missing or another member's board", async ({ context, browser }, info) => {
  expect(await signInAs(context, "owner")).toBe(true);
  const initial = await (await context.request.get(`/api/dashboards?orgId=${orgId}`)).json();
  const create = await context.request.post("/api/dashboards", { data: { orgId, action: "create", name: `Reset guard ${Date.now()}`, layout: [], activate: true } });
  expect(create.ok()).toBe(true); const board = await create.json();
  const member = await browser.newContext({ baseURL: String(info.project.use.baseURL) });
  try {
    expect(await signInAs(member, "member")).toBe(true);
    const denied = await member.request.post("/api/dashboards", { data: { orgId, action: "reset", id: board.id, activate: true } });
    expect(denied.ok()).toBe(false);
    const missing = await context.request.post("/api/dashboards", { data: { orgId, action: "reset", id: "00000000-0000-4000-8000-000000000099", activate: true } });
    expect(missing.ok()).toBe(false);
    expect((await (await context.request.get(`/api/dashboards?orgId=${orgId}`)).json()).active.layout).toEqual([]);
  } finally {
    await member.close();
    await context.request.delete("/api/dashboards", { data: { orgId, id: board.id } });
    if (initial.active.id) await context.request.post("/api/dashboards", { data: { orgId, id: initial.active.id, action: "activate" } });
  }
});

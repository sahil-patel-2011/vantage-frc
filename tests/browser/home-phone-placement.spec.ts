import { expect, test, type Page } from "@playwright/test";
import type { DashboardWidgetLayout } from "../../apps/web/lib/dashboard/catalog";
import { signInFixture } from "./session";

const orgId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const home = `/dashboard?orgId=${orgId}`;
const storedDock = `vantage.phone-bar.v1:${userId}:${orgId}`;
const original: DashboardWidgetLayout[] = [
  { i: "calendar", type: "calendar_today", x: 0, y: 0, w: 4, h: 3 },
  { i: "hours", type: "hours_month", x: 4, y: 0, w: 3, h: 2, config: { fixedSize: true } },
];

/** Route-backed fixture. A reload reads only the server-acknowledged board. */
async function openHome(page: Page) {
  const server = { layout: original, writes: 0, reject: false };
  await signInFixture(page.context());
  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/me") return route.fulfill({ json: { authenticated: true, userId, orgId, role: "owner", memberships: [{ orgId, role: "owner" }] } });
    if (pathname !== "/api/dashboards") return route.fulfill({ json: {} });
    const meta = { id: "phone-fixture", scope: "personal", isActive: true, name: "Pit board" };
    if (route.request().method() === "POST") {
      server.writes++;
      if (server.reject) return route.fulfill({ status: 503, json: { error: "Try saving again." } });
      server.layout = route.request().postDataJSON().layout;
      return route.fulfill({ json: { ...meta, layout: server.layout } });
    }
    return route.fulfill({ json: {
      role: "owner", boards: [meta], active: { ...meta, layout: server.layout }, context: { tbaConfigured: true },
      widgets: {
        calendar_today: { type: "calendar_today", status: "live", data: { items: Array.from({ length: 6 }, (_, index) =>
          ({ id: `${index}`, title: `Practice ${index + 1}`, startsAt: "2027-01-15T16:00:00Z", endsAt: "2027-01-15T17:00:00Z" })) } },
        hours_month: { type: "hours_month", status: "live", data: { hours: 2 } },
      },
    } });
  });
  await page.goto(home);
  await page.getByTestId("dash-customize").tap();
  return server;
}

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("tap/keyboard edits change real phone shapes, survive retry/reload, and Cancel restores the saved board", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const server = await openHome(page);
  const card = page.locator('[data-widget-id="calendar"]');
  const grip = card.getByRole("button", { name: "Arrange Coming up" });
  const sheet = page.getByRole("dialog", { name: "Arrange Coming up" });
  const width = async () => (await card.boundingBox())!.width;
  const wide = await width();
  await grip.press("Enter");
  await sheet.getByRole("button", { name: "Small", exact: true }).tap();
  await expect(card.locator(".dash-calendar-agenda li")).toHaveCount(1);
  expect(await width()).toBeLessThan(wide * 0.6);
  await sheet.getByRole("button", { name: "Move later" }).press("Enter");
  await expect(page.getByTestId("dash-grid-item").first()).toHaveAttribute("data-widget-id", "hours");
  await page.keyboard.press("Escape");
  await expect(grip).toBeFocused();
  await page.getByTestId("dash-edit-more").tap();
  await page.getByTestId("dash-preview").tap();
  await card.getByRole("link", { name: "Coming up" }).click();
  await page.getByRole("button", { name: "Keep editing" }).tap();
  server.reject = true;
  await page.getByTestId("dash-preview-save").tap();
  await expect(page.getByTestId("dash-toast")).toContainText("Try saving again.");
  server.reject = false;
  await page.getByTestId("dash-preview-save").tap();
  await expect(page.getByTestId("dash-preview-save")).toHaveCount(0);
  expect(server.layout.find(item => item.i === "calendar")).toMatchObject({ w: 3, h: 2, config: { fixedSize: true } });
  await page.reload();
  await expect(card.locator(".dash-calendar-agenda li")).toHaveCount(1);
  await expect(page.getByTestId("dash-grid-item").first()).toHaveAttribute("data-widget-id", "hours");
  await page.getByTestId("dash-customize").tap();
  await grip.tap();
  await sheet.getByRole("button", { name: "Extra large" }).tap();
  await expect(card.locator(".dash-calendar-agenda li")).toHaveCount(6);
  await sheet.getByRole("button", { name: "Close dialog" }).tap();
  await page.getByTestId("dash-edit-cancel").tap();
  await page.getByRole("button", { name: "Discard changes", exact: true }).tap();
  await expect(card.locator(".dash-calendar-agenda li")).toHaveCount(1);
  expect(server.writes).toBe(2);
});

test("touch near a dock slot and tap-to-pin use the same draft; a fixed Home drop cannot reorder", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Trusted touch input uses the Chromium touch protocol.");
  const server = await openHome(page);
  const grip = page.getByRole("button", { name: "Arrange Coming up" });
  const editor = page.getByRole("dialog", { name: "Edit bottom bar" });
  const cdp = await page.context().newCDPSession(page);
  async function dropAt(at: number) {
    await grip.scrollIntoViewIfNeeded();
    const box = (await grip.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + 16 }] });
    const slot = page.locator(`[data-phone-dock-slot="${at}"]`);
    await expect(slot).toBeVisible();
    const dest = (await slot.boundingBox())!;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: dest.x + dest.width / 2, y: dest.y + (at ? -6 : 8) }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  await dropAt(0);
  await expect(editor).toHaveCount(0);
  await dropAt(4);
  await expect(editor.getByRole("button", { name: "Position 5: Team calendar" })).toBeVisible();
  await editor.getByRole("button", { name: "Cancel" }).tap();
  expect(await page.evaluate(key => localStorage.getItem(key), storedDock)).toBeNull();
  await grip.tap();
  await page.getByRole("button", { name: "Put shortcut in bottom bar" }).tap();
  await expect(editor.getByRole("button", { name: "Save bar" })).toBeDisabled();
  await editor.getByRole("button", { name: /^Position 5:/ }).press("Enter");
  await editor.getByRole("combobox").selectOption("");
  await editor.getByRole("button", { name: /^Position 2:/ }).press("Enter");
  await editor.getByRole("button", { name: "Save bar" }).tap();
  await page.getByTestId("dash-edit-done").tap();
  await page.reload();
  const island = page.getByTestId("soft-island");
  await expect(island.getByRole("link", { name: "Team calendar" })).toHaveAttribute("href", `/team?tab=calendar&orgId=${orgId}`);
  await expect(island.locator(":scope > :nth-child(2)")).toHaveAttribute("aria-hidden", "true");
  await expect(island.locator(":scope > :nth-child(5)")).toHaveAccessibleName("Team calendar");
  await expect(page.getByTestId("dash-grid-item").first()).toHaveAttribute("data-widget-id", "calendar");
  expect(server.writes).toBe(0);
});

test("a dock draft cannot overwrite newer slots; a storage failure keeps the draft for retry", async ({ page, context }) => {
  await page.addInitScript(key => {
    let fail = true;
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && fail) { fail = false; throw new DOMException("Full", "QuotaExceededError"); }
      write.call(this, name, value);
    };
  }, storedDock);
  const server = await openHome(page);
  const editor = page.getByRole("dialog", { name: "Edit bottom bar" });
  const pin = async () => {
    await page.getByRole("button", { name: "Arrange Coming up" }).tap();
    await page.getByRole("button", { name: "Put shortcut in bottom bar" }).tap();
    await editor.getByRole("button", { name: /^Position 5:/ }).tap();
  };
  await pin();
  const other = await context.newPage();
  await other.goto("/robots.txt");
  const external = ["home", null, "team", "build", "business"];
  await other.evaluate(({ key, slots }) => localStorage.setItem(key, JSON.stringify(slots)), { key: storedDock, slots: external });
  await other.close();
  await editor.getByRole("button", { name: "Save bar" }).tap();
  await expect(editor.getByRole("status")).toContainText("changed in another tab");
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), storedDock)).toEqual(external);
  await editor.getByRole("button", { name: "Cancel" }).tap();
  await pin();
  await editor.getByRole("button", { name: "Save bar" }).tap();
  await expect(editor.getByRole("status")).toContainText("couldn't save");
  await expect(editor.getByRole("button", { name: "Position 5: Team calendar" })).toBeVisible();
  await editor.getByRole("button", { name: "Save bar" }).tap();
  await expect(editor).toHaveCount(0);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), storedDock))
    .toEqual(["home", null, "team", "build", "calendar_today"]);
  expect(server.writes).toBe(0);
});

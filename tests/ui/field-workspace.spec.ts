import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { tourOrg, tourPaths, tourWorkspace } from "../../scripts/marketing/tour-workspace";
import { baseOrigin } from "../browser/session";
import { accessible } from "./fixture";

for (const [width, theme] of [[320, "dark"], [390, "light"], [1360, "dark"]] as const) {
  test(`field score sheet remains labelled and usable at ${width}px in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await tourWorkspace(page, baseOrigin());
    await page.goto(tourPaths.home);
    await expect(page.getByRole("heading", { name: "GRITS 2026" }).getByRole("link")).toHaveAttribute("href", `/command?orgId=${tourOrg}`);
    await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
    const sheet = page.getByRole("group", { name: "Projected score" });
    await expect(sheet.locator("dt")).toHaveText(["Red", "Blue"]);
    await expect(sheet.locator("dd")).toHaveText(["137", "95"]);
    await expect(page.locator('dl[aria-label="Match lineup"] dd')).toHaveText(["6772, 4112", "5293, 832, 7538"]);
    await expect(page.getByRole("group", { name: "83% chance we win" })).toBeVisible();
    expect(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await accessible(page, '[data-widget-type="next_match"]');
    await page.getByTestId("dash-board-chip").click();
    await page.getByRole("menuitemradio", { name: "Shop night" }).click();
    await expect(page.getByTestId("dash-board-chip")).toHaveText("Shop night");
    await expect(page.getByRole("heading", { name: "GRITS 2026" })).toBeVisible();
  });
}

test("saved odds never hide independent points, and missing points stay distinct from zero", async ({ page }) => {
  await tourWorkspace(page, baseOrigin());
  const data: Record<string, unknown> = {
    matchKey: "2026gagr_qm32", compLevel: "qm", matchNumber: null, ourAlliance: "blue",
    redPredicted: "0", bluePredicted: 22, redLow: 0, redHigh: 4, blueLow: 16, blueHigh: 30, pBlue: 0,
    partners: ["832", "7538"], opponents: ["1414", "6772", "4112"],
  };
  await page.route("**/api/dashboards?**", route => route.fulfill({ json: {
    role: "owner", active: { id: "field", name: "Field", scope: "personal", layout: [{ i: "next", type: "next_match", x: 0, y: 0, w: 6, h: 4 }] },
    context: { tbaConfigured: true }, widgets: { next_match: { type: "next_match", status: "live", data } },
  } }));
  await page.goto(tourPaths.home);
  const card = page.locator('[data-widget-type="next_match"]');
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Team dashboard");
  await expect(card.locator(".nm-match")).toHaveText("Match");
  const sheet = card.getByRole("group", { name: "Projected score" });
  await expect(sheet.locator("dt")).toHaveText(["Blue", "Red"]);
  await expect(sheet.locator("dd")).toHaveText(["22 Range 16 to 30", "0 Range 0 to 4"]);
  await expect(card.locator('dl[aria-label="Match lineup"] dd').first()).toHaveText("832, 7538");
  await expect(card.locator(".nm-bar i")).toHaveCSS("width", "0px");
  for (const change of [{ grounded: false }, { grounded: true, modelVersion: "demo" }]) {
    Object.assign(data, change);
    await page.reload();
    await expect(card.getByText("No win chance for this match yet.")).toBeVisible();
    await expect(sheet.locator("dd")).toHaveText(["22 Range 16 to 30", "0 Range 0 to 4"]);
  }
  Object.assign(data, { modelVersion: null, redPredicted: null, pBlue: 0.6 });
  await page.reload();
  await expect(card.getByRole("group", { name: "60% chance we win" })).toBeVisible();
  await expect(sheet).toHaveCount(0);
});

test("the kiosk and rotating pit board show one bumper instruction that fits a 720p TV", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const match = { matchKey: "2026gagr_qm32", compLevel: "qm", matchNumber: 32, scheduledTime: new Date(Date.now() + 180_000).toISOString(),
    redAlliance: { teamKeys: ["frc1414", "frc6772", "frc4112"] }, blueAlliance: { teamKeys: ["frc5293", "frc832", "frc7538"] } };
  const board = { board: { name: "Pit board", preset: "next_match", widgets: [{ type: "next_match" }] },
    organization: { teamNumber: 832, name: "Practice workspace" }, progress: { qualsTotal: 60, qualsPlayed: 29, playoffTotal: 0, playoffPlayed: 0 },
    nextMatch: match, schedule: [match], updatedAt: new Date().toISOString() };
  await page.route("**/api/display/**", route => route.fulfill({ json: route.request().url().includes("/intel?") ? { intel: null, forecast: null } : board }));
  for (const route of ["/display/kiosk", "/display/stage"]) {
    await page.goto(`${route}?token=local-field-test`);
    const cue = page.getByText("Blue bumpers", { exact: true });
    await expect(cue).toBeInViewport();
    expect(await cue.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(page.getByText("Qual 32", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("WE ARE BLUE")).toHaveCount(0);
  }
});

test("all six bundled desktop pages load their palette offline, and theme preview is immediate", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", message => { if (/content security policy|refused to load/i.test(message.text())) errors.push(message.text()); });
  const localPage = (name: string) => pathToFileURL(resolve("apps/desktop", `${name}.html`)).href;
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const name of ["welcome", "gate", "update", "offline", "local-ai", "pi-setup"]) {
      await page.goto(localPage(name));
      const sheetLoaded = await page.evaluate(() => [...document.styleSheets].some(sheet => sheet.href?.endsWith("/desktop-palette.css")));
      expect(sheetLoaded, name).toBe(true);
      const surface = await page.evaluate(() => {
        const probe = document.createElement("i");
        probe.style.color = "var(--bg)";
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      });
      expect(surface, `${name}/${theme}`).toBe(theme === "dark" ? "rgb(22, 22, 24)" : "rgb(245, 245, 247)");
    }
  }
  await page.goto(localPage("welcome"));
  await page.getByText("Light", { exact: true }).click();
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(245, 245, 247)");
  await page.getByText("Follow system", { exact: true }).click();
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(22, 22, 24)");
  expect(errors).toEqual([]);
});

import { expect, test } from "@playwright/test";
import { accessible, isolateUi, orgId } from "./fixture";

test("the pending TV setup steps are legible in the phone's light appearance", async ({ page, context }) => {
  await isolateUi(page, context, "light");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.route("**/api/display/boards?**", (r) =>
    r.fulfill({ json: { canManage: true, boards: [], tokens: [], activeEventKey: null } }),
  );
  await page.goto(`/competition?tab=event-pit-tv&orgId=${orgId}`);
  await expect(page.locator(".disp-progress")).toBeVisible({ timeout: 25_000 });
  await accessible(page, ".disp-progress");
});

test("a connected Pi follows a saved appearance without recreating the stream when the clock ticks", async ({
  page,
}, info) => {
  let theme = "dark";
  await page.route("**/api/display/snapshot?**", (r) =>
    r.fulfill({
      json: {
        board: {
          name: "Drive station",
          preset: "custom",
          widgets: [
            { type: "next_match" },
            { type: "prediction" },
            { type: "pit_stream", config: { theme, url: "https://www.youtube.com/watch?v=fixture1234" } },
          ],
        },
        organization: { name: "Fixture", teamNumber: 254 },
        activeEvent: { name: "Practice field" },
        nextMatch: {
          matchKey: "2027test_qm15",
          matchNumber: 15,
          compLevel: "qm",
          scheduledTime: new Date(Date.now() + 222000).toISOString(),
          redAlliance: { teamKeys: ["frc254", "frc2", "frc3"] },
          blueAlliance: { teamKeys: ["frc4", "frc5", "frc6"] },
        },
        scouting: { reports: 0, assignments: 0, openDisagreements: 0 },
        updatedAt: new Date().toISOString(),
      },
    }),
  );
  await page.route("**/api/display/intel?**", (r) =>
    r.fulfill({
      json: { forecast: { matchKey: "2027test_qm15", red: 94, blue: 88, pRed: 0.55, observedMatches: 8 } },
    }),
  );
  await page.route("https://www.youtube-nocookie.com/**", (r) =>
    r.fulfill({
      contentType: "text/html; charset=utf-8",
      body: '<body style="display:grid;place-items:center;background:#18242b;color:white;font:22px system-ui">Field stream · browser fixture</body>',
    }),
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/display/pit?token=scene-test");
  const wall = page.locator("main.display-kiosk"),
    frame = page.getByTitle("Live field stream"),
    clock = page.locator(".wall-clock > strong");
  await expect(wall).toHaveAttribute("data-wall-theme", "dark");
  await frame.evaluate((el) => el.setAttribute("data-frame-probe", "still-mounted"));
  const first = await clock.innerText();
  await expect(clock).not.toHaveText(first);
  theme = "light";
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(wall).toHaveAttribute("data-wall-theme", "light");
  await expect(frame).toHaveAttribute("data-frame-probe", "still-mounted");
  expect((await frame.boundingBox())!.width).toBeGreaterThan(1280 * 0.7);
  await expect(page.getByText("55% chance our alliance wins · 45% opponent")).toBeVisible();
  await page.screenshot({ path: info.outputPath("pit-tv-light.png") });
});

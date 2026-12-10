import { expect, test } from "@playwright/test";
import { signInFixture } from "./session";

const orgId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const eventKey = "2027test", matchKey = `${eventKey}_qm1`;
const schema = { id: "33333333-3333-4333-8333-333333333333", orgId, year: 2027, type: "match", version: 1,
  definition: { title: "Match observations", fields: [{ key: "notes", type: "short_answer", label: "Notes" }] } };

for (const path of ["/scout/match", "/scout/entry"]) {
  test(`${path}: an unassigned member can take the next open seat without overriding a racing scout`, async ({ page, context }) => {
    await signInFixture(context);
    const opens: Array<{ teamKey: string; duplicate?: boolean }> = [];
    await page.route("**/api/**", route => {
      const { pathname } = new URL(route.request().url());
      const json = (body: unknown) => route.fulfill({ json: body });
      if (pathname === "/api/me") return json({ authenticated: true, userId, orgId, role: "scout", memberships: [{ orgId, role: "scout" }] });
      if (pathname === "/api/scouting/bootstrap") return json({ eventKey, schemas: [schema], assignments: [], recentEntries: [], scouted: [],
        scoutIdentity: { userId, displayName: "Member" }, matches: [{ matchKey, matchNumber: 1, compLevel: "qm", actualTime: null,
          redAlliance: { team_keys: ["frc1", "frc2", "frc3"] }, blueAlliance: { teamKeys: ["frc4", "frc5", "frc6"] } }] });
      if (pathname !== "/api/scouting/stations") return json({});
      if (route.request().method() === "GET") return json({ orgId, eventKey, scouted: [{ matchKey, teamKey: "frc2" }, { matchKey, teamKey: "frc5" }], active: [] });
      const body = route.request().postDataJSON();
      if (body.action === "release") return json({ status: "released" });
      opens.push(body);
      return json(body.teamKey === "frc1" && !body.duplicate ? { status: "conflict", reason: "active" } : { status: "claimed" });
    });
    await page.goto(`${path}?${new URLSearchParams({ orgId, eventKey })}`);
    const start = page.getByRole("button", { name: "Scout an open robot in Qual 1" });
    await expect(start).toBeVisible();
    const red = page.getByRole("button", { name: /Scout team 2, Red 2.*Already scouted/ });
    const blue = page.getByRole("button", { name: /Scout team 5, Blue 2.*Already scouted/ });
    await expect(red).toHaveCSS("border-top-style", "dashed");
    await expect(blue).toBeEnabled();
    expect(await red.evaluate(el => getComputedStyle(el).borderTopColor)).not.toBe(await blue.evaluate(el => getComputedStyle(el).borderTopColor));
    expect(opens).toHaveLength(0); // merely showing the recommendation never claims it
    await start.click();
    const header = path === "/scout/match" ? page.getByRole("button", { name: "Change robot" }) : page.getByRole("group", { name: "Robot you are scouting" });
    await expect(header).toContainText("3");
    expect(opens.some(row => row.teamKey === "frc1")).toBe(true);
    expect(opens.some(row => row.teamKey === "frc2" || row.duplicate)).toBe(false);
    if (path === "/scout/match") {
      await expect(page).toHaveURL(/teamKey=frc3/);
      await page.goBack();
      await expect(start).toBeVisible();
    }
    // Choosing an exact seat intentionally is a different workflow: no silent reroute.
    await page.getByRole("button", { name: /Scout team 1, Red 1/ }).click();
    await expect(page.getByRole("region", { name: "Check scouting coverage" })).toBeVisible();
    await page.getByRole("button", { name: "Scout anyway" }).click();
    await expect(header).toContainText("1");
    expect(opens.some(row => row.teamKey === "frc1" && row.duplicate)).toBe(true);
  });
}

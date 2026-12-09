import { expect, test } from "@playwright/test";
import { isolateUi, orgId } from "./fixture";

// Controlled markup exercises the shared shell behavior, including the two action-row
// shapes still used by feature pages. It does not claim their underlying writes work.
for (const route of ["/notifications", "/scout/teams"]) {
  test(`suggestions keep a reachable action when the layout or destination changes on ${route}`, async ({ page, context }) => {
    await isolateUi(page, context);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${route}?orgId=${orgId}`);
    const main = page.locator("main").first();
    // Both routes replace loading content. Attach to the settled fixture state,
    // otherwise React can remove the fixture before the observer sees it.
    if (route === "/notifications") await expect(main.getByRole("heading", { name: "No notifications yet" })).toBeVisible();
    else await expect(main.getByRole("button", { name: "Retry scouting" })).toBeVisible();
    await main.evaluate((root, id) => {
      const fixture = document.createElement("div");
      fixture.id = "action-visibility-fixture";
      fixture.innerHTML = `<style>@media(max-width:640px){#desktop-destination{display:none}}</style>
        <a id="desktop-destination" href="/team?tab=todos&amp;orgId=${id}&amp;task=fixture">Open task</a>
        <section aria-label="Next actions"><ol>
          <li><a class="app-button" href="/team?task=fixture&amp;orgId=${id}&amp;tab=todos">Review task</a>
            <button type="button">Keep task reminder</button></li>
          <li><a class="edc-next-action" href="/team?tab=todos&amp;orgId=other&amp;task=fixture"><strong>Other team’s task</strong></a></li>
        </ol></section>`;
      root.append(fixture);
    }, orgId);
    const fixture = page.locator("#action-visibility-fixture");
    const review = fixture.locator("a.app-button");
    await expect(review).toHaveAttribute("data-repeat", "");
    await expect(review).toBeHidden();
    await expect(fixture.getByRole("button", { name: "Keep task reminder" })).toBeVisible();
    await expect(fixture.getByRole("link", { name: "Other team’s task" })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(review).toBeVisible();
    await review.focus();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(review).toBeFocused();
    await fixture.getByRole("button").focus();
    await expect(review).toBeHidden();
    await fixture.locator("#desktop-destination").evaluate(el => el.setAttribute("href", "/team?tab=todos&task=different"));
    await expect(review).toBeVisible();
  });
}

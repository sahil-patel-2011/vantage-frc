import { expect, test } from "@playwright/test";
import { accessible, isolateUi, orgId } from "./fixture";
import { PRODUCT_HUBS, hubHref } from "../../apps/web/lib/nav/hubs";
import { writeFileSync } from "node:fs";
import { inspectActionSurfaces } from "../action-surfaces";

const routes = [
  "/dashboard", "/team", "/team?tab=attendance", "/team?tab=todos", "/team?tab=knowledge", "/team?tab=logistics",
  "/build", "/build?tab=cad", "/build?tab=code", "/build?tab=fmea", "/build?tab=inventory",
  "/business", "/business?tab=finance", "/business?tab=sponsors", "/business?tab=evidence",
  "/ai", "/ai?tab=writer", "/ai?tab=agent", "/ai?tab=budgets", "/ai?tab=decisions", "/ai/connect",
  "/account?tab=appearance", "/notifications", "/forms", "/help", "/security", "/parents", "/reimbursements", "/gearbox", "/team/ai-keys", "/learn/6925",
];
for (const width of [320, 390, 768, 1440]) for (const theme of ["light", "dark"]) test(`workspace recovery states are accessible at ${width}px ${theme}`, async ({ page: initialPage, context }, info) => {
  test.setTimeout(process.env.PRODUCT_UI_FULL === "1" ? 1_800_000 : 600_000);
  await isolateUi(initialPage, context, theme, { allPages: true });
  const findings: Array<{ route: string; error: string }> = [];
  const errors: string[] = [];
  const visited: string[] = [];
  const actionSurfaces: Array<{ route: string } & Awaited<ReturnType<typeof inspectActionSurfaces>>> = [];
  const registered = process.env.PRODUCT_UI_FULL === "1" ? [...new Set([...routes,
    ...PRODUCT_HUBS.filter(hub => hub.id !== "media").flatMap(hub => hub.tabs.map(tab => hubHref(hub.href, tab.id))),
  ])] : routes;
  const requested=process.env.PRODUCT_UI_ROUTES?.split(",").filter(Boolean);
  if(requested?.some(route=>!registered.includes(route)))throw new Error("Requested route is not in this audit.");
  const census=requested?.length ? registered.filter(route=>requested.includes(route)) : registered;
  for (const route of census) {
    // A redirect on the preceding page must not cancel navigation on the next.
    const page = await context.newPage();
    await page.setViewportSize({ width, height: 900 });
    // This is a contrast/layout census. Interaction tests cover normal motion;
    // a recovery card halfway through fading in has no stable foreground color.
    await page.emulateMedia({ reducedMotion: "reduce" });
    page.on("pageerror", error => errors.push(`${route}: ${error.message}`));
    const href = `${route}${route.includes("?") ? "&" : "?"}orgId=${orgId}`;
    try {
      const response = await page.goto(href, { waitUntil: "commit" });
      expect(response?.status(), route).toBe(200);
      await expect(page.locator("main").first()).toBeVisible({ timeout: 25_000 });
      await page.waitForLoadState("domcontentloaded");
      // Next can stream tab-specific metadata after the shell and its main heading.
      await expect(page).toHaveTitle(/\S/);
      // Some workspaces keep a connection open. Readiness is the visible task,
      // not a silent network or a page header above an unresolved skeleton.
      await expect(page.locator("main [aria-busy='true']:visible,main[aria-busy='true']:visible").first()).toBeHidden({timeout:25_000});
      await expect(page.getByRole("heading", {name:/^Loading/}).first()).toBeHidden();
      await expect(page.locator("body")).not.toContainText("Application error");
      const actions = await inspectActionSurfaces(page);
      actionSurfaces.push({ route, ...actions });
      expect(actions.overBudget, route).toEqual([]);
      await accessible(page);
      await page.screenshot({ path: info.outputPath(`${route.replace(/\W/g, "-")}.png`) });
    } catch (error) { findings.push({ route, error: String(error) }); }
    finally { await page.close(); }
    visited.push(route);
    writeFileSync(info.outputPath("audit.json"), JSON.stringify({ width, theme, visited, findings, errors, actionSurfaces }, null, 2));
    if (visited.length % 25 === 0) console.log(`UI recovery census: ${visited.length}/${census.length}; ${findings.length} findings`);
  }
  await info.attach("workspace-findings", { path: info.outputPath("audit.json"), contentType: "application/json" });
  expect(errors).toEqual([]);
  expect(findings).toEqual([]);
});

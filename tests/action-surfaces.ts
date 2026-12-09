import type { Page } from "@playwright/test";
import { destinationKey } from "../apps/web/lib/nav/next-action-duplicates";

/** Measure the rendered commands in one task at a time. Two "Edit" buttons for
 * different records, or a tab and a form submit, are not evidence of duplication. */
export async function inspectActionSurfaces(page: Page) {
  const { base, appShell, groups } = await page.evaluate(() => {
    const region = '[role="toolbar"],nav.product-hub-related,section[aria-label="Next actions"],section[class*="next-actions"]';
    const groups = [...document.querySelectorAll<HTMLElement>(region)].map(node => {
      const controls = [...node.querySelectorAll<HTMLElement>("button,a[href],summary")].filter(el => {
        if (el.closest(region) !== node || el.closest('[hidden],[inert],[aria-hidden="true"],.page-options-panel,[role="menu"]')) return false;
        const closed = el.closest("details:not([open])");
        if (closed && !closed.querySelector(":scope > summary")?.contains(el)) return false;
        return el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
      });
      return {
        name: node.getAttribute("aria-label") || "Related tools",
        capped: node.dataset.pageToolbar === "actions",
        commands: controls.map(el => ({
          label: (el.getAttribute("aria-label") || el.innerText).trim().replace(/\s+/g, " "),
          href: el instanceof HTMLAnchorElement && (!el.target || el.target === "_self") &&
            !el.matches('[download],[aria-controls],[aria-haspopup],[aria-disabled="true"],[role]:not([role="link"])')
            ? el.getAttribute("href") : null,
        })),
      };
    });
    return { base: location.href, appShell: document.body.classList.contains("has-app-shell"), groups };
  });
  const overBudget: string[] = [];
  const repeatedLinks: { group: string; first: string; next: string }[] = [];
  for (const { name, capped, commands } of groups) {
    if (capped && commands.length > 2) overBudget.push(`${name}: ${commands.map(c => c.label).join(", ")}`);
    const seen = new Map<string, string>();
    for (const { label, href } of commands) {
      const key = href && href !== "#" ? destinationKey(href, base, appShell) : null;
      if (!key) continue;
      if (seen.has(key)) repeatedLinks.push({ group: name, first: seen.get(key)!, next: label });
      else seen.set(key, label);
    }
  }
  return { overBudget, repeatedLinks };
}

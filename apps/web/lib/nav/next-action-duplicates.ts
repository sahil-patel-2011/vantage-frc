/**
 * Which "Next actions" links repeat a link the page already shows.
 *
 * About 160 pages build their own next-actions row, and most build it from the same
 * destinations as their related links or their empty state: Dossier listed Strategy,
 * Scouting and Pick desk under the team field and again as next actions; Alumni's only next
 * action pointed at the form directly beneath it, which its empty state also offered. A
 * handful of modules drop those repeats by hand (`dropRelatedStripDuplicates`); this is the
 * same rule applied once, to what is actually on screen.
 */

import { LEGACY_HUB_REDIRECTS } from "./legacy-redirects";
import { ORG_EXEMPT_HREFS } from "./product-nav";

const exactRedirects = new Map(LEGACY_HUB_REDIRECTS.filter(row => !row.source.includes(":"))
  .map(row => [row.source, row] as const));

/** Compare navigations, not labels. Only the Vantage shell carries the current team
 * into unscoped links. The standalone Scouting app has its own routing rules. */
export function destinationKey(href: string, base: string, inAppShell = true): string | null {
  let page: URL;
  let url: URL;
  try {
    page = new URL(base);
    url = new URL(href, page);
  } catch {
    return null;
  }
  if (!href.trim() || !/^https?:$/.test(url.protocol) || url.origin !== page.origin) return null;
  const path = url.pathname.replace(/\/+$/, "") || "/";
  // Don't merge downloads, auth handoffs, or other requests just because the path looks alike.
  if (/^\/(?:api|_next|\.well-known)(?:\/|$)|\.[a-z\d]{2,5}$/i.test(path)) return null;
  const params = url.searchParams;
  if (inAppShell) {
    const orgs = params.getAll("orgId");
    if (orgs.length === 1 && orgs[0] === page.searchParams.get("orgId") && !ORG_EXEMPT_HREFS.has(path)
      && !path.startsWith("/admin") && !(path === "/workspace" && params.has("next"))) params.delete("orgId");
    // Narrow to exact registered redirects with only understood parameters. Never infer
    // equivalence between a filtered report and the hub's default view.
    const route = exactRedirects.get(path);
    const tab = params.get("tab");
    if (route && [...params.keys()].every(key => key === "orgId" || key === "tab")
      && params.getAll("tab").length <= 1 && (!params.has("tab") || (tab && route.subTabs?.includes(tab)))) {
      const dest = new URL((tab && route.subTabDestinations?.[tab]) || route.destination, url);
      if (tab && !route.subTabDestinations?.[tab]) dest.searchParams.set("sub", tab);
      for (const org of params.getAll("orgId")) dest.searchParams.append("orgId", org);
      dest.hash = url.hash;
      url = dest;
    }
  }
  url.searchParams.sort();
  return `${url.origin}${url.pathname.replace(/\/+$/, "") || "/"}${url.search}${url.hash}`;
}

/**
 * For each next action, in order: is it a repeat? Either the page shows a link to the same
 * place elsewhere (`offered`), or an earlier next action already goes there.
 */
export function duplicateNextActions(actions: readonly string[], offered: readonly string[], base: string, inAppShell = true): boolean[] {
  const seen = new Set(offered.map((href) => destinationKey(href, base, inAppShell)).filter((key): key is string => key !== null));
  return actions.map((href) => {
    const key = destinationKey(href, base, inAppShell);
    if (key === null) return false;
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
}

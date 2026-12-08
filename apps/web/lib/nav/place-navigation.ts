import { hubMoreTools, type HubMoreToolsGroup } from "./hub-more-tools";
import { hubNavigationSections } from "./hub-navigation";
import { hubById, type ProductHubDef } from "./hubs";
import { mainMenuSections } from "./main-menu";
import { PRODUCT_NAV_GROUPS, type ProductNavIcon } from "./product-nav";

export type PlaceSection = { href: string; label: string; icon: ProductNavIcon };

export type PlaceNavigation = {
  /** "Competition": the navigation is named "Competition sections". */
  label: string;
  /** Empty when one section or none is left: one section is not a choice. */
  sections: PlaceSection[];
  more: HubMoreToolsGroup[];
};

/**
 * A place's sections and its More tools, for whichever surface draws them: the sidebar under the
 * place on a computer, the row under the title on a phone. Null when there is nothing to choose.
 * `allowed` applies the same access and sponsor rules everywhere.
 */
export function placeNavigation(hubId: ProductHubDef["id"], allowed: (href: string) => boolean): PlaceNavigation | null {
  const hub = hubById(hubId);
  const section = mainMenuSections(PRODUCT_NAV_GROUPS, allowed).find((entry) => entry.id === hubId);
  const onRow = new Set(hubNavigationSections(hub, hub.tabs).map((entry) => entry.id));
  const more = hubMoreTools(hub, onRow, allowed);
  const sections = section && section.items.length >= 2 ? section.items : [];
  if (!sections.length && !more.length) return null;
  return { label: section?.label ?? hub.label, sections, more };
}

/** A More tools link is the page in view when its path and every query value it names match. */
export function moreToolIsOpen(pathname: string, search: string, href: string): boolean {
  const [path, query = ""] = href.split("?");
  if (pathname !== path) return false;
  const have = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return [...new URLSearchParams(query)].every(([key, value]) => have.get(key) === value);
}

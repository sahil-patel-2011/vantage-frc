import type { DashboardWidgetType } from "../dashboard/catalog";
import { isCurrentDestination } from "./current-destination";
import { PRODUCT_HUBS } from "./hubs";
import { PLACES, type PlaceId } from "./places";
import type { ProductNavIcon } from "./product-nav";

/** Navigation shortcuts, not copies of a board or its team data. */
export type DockTile = { id: string; href: string; label: string; shortLabel: string; icon: ProductNavIcon };
type WidgetShortcut = DockTile & { id: DashboardWidgetType };

export const WIDGET_SHORTCUTS: readonly WidgetShortcut[] = [
  { id: "calendar_today", label: "Team calendar", shortLabel: "Calendar", icon: "calendar", href: "/team?tab=calendar" },
  { id: "scouting_coverage", label: "Scout a match", shortLabel: "Scout", icon: "scout", href: "/competition?tab=scouting" },
  { id: "team_todos", label: "Team tasks", shortLabel: "Tasks", icon: "assignment", href: "/team?tab=todos" },
  { id: "match_schedule", label: "Match schedule", shortLabel: "Matches", icon: "calendar", href: "/competition?tab=schedule" },
  { id: "my_day", label: "My day", shortLabel: "My day", icon: "activity", href: "/competition?tab=my-day" },
  { id: "prediction_summary", label: "Match plan", shortLabel: "Strategy", icon: "target", href: "/competition?tab=strategy" },
  { id: "team_chat", label: "Team chat", shortLabel: "Chat", icon: "chat", href: "/team?tab=messages" },
  { id: "robot_readiness", label: "Robot readiness", shortLabel: "Robot", icon: "cube", href: "/competition?tab=match-checklist" },
  { id: "duties", label: "Duties", shortLabel: "Duties", icon: "clipboard", href: "/team?tab=duties" },
  { id: "batteries", label: "Battery fleet", shortLabel: "Batteries", icon: "bolt", href: "/build?tab=batteries" },
  { id: "next_match", label: "Match briefing", shortLabel: "Briefing", icon: "swords", href: "/competition?tab=briefing" },
  { id: "competition_snapshot", label: "Event rankings", shortLabel: "Ranks", icon: "stats", href: "/competition?tab=rankings" },
  { id: "alliance_desk", label: "Alliance desk", shortLabel: "Alliances", icon: "target", href: "/competition?tab=alliance-selection-desk" },
  { id: "hours_month", label: "My shop hours", shortLabel: "Hours", icon: "activity", href: "/team?tab=hours-self-view" },
  { id: "files_recent", label: "Team files", shortLabel: "Files", icon: "clipboard", href: "/team?tab=files" },
  { id: "learn_progress", label: "Learn CAD", shortLabel: "Learn", icon: "cube", href: "/build?tab=cad-learn" },
];

export const DOCK_CATALOG: readonly DockTile[] = [...PLACES, ...WIDGET_SHORTCUTS];
// Some hub tabs send the user to the tool's standalone screen. Keep the
// shortcut selected there too; a redirect is not a change of destination.
const toolRoutes = new Map<string, string>(PRODUCT_HUBS.flatMap(hub => hub.tabs.flatMap(tab =>
  tab.legacyHref ? [[`${hub.href}?tab=${tab.id}`, tab.legacyHref] as const] : [])));
export const DEFAULT_DOCK = PLACES.map((place) => place.id as string);
export const EDIT_DOCK = "vantage:edit-phone-dock";
export const HOME_WIDGET_DRAG = "vantage:home-widget-drag";
export type DockSlots = (string | null)[];

export function sameDockSlots(a: DockSlots, b: DockSlots): boolean {
  return a.length === b.length && a.every((id, at) => id === b[at]);
}

export function readDockSlots(raw: string | null): DockSlots {
  try {
    const slots: unknown = JSON.parse(raw ?? "null");
    if (Array.isArray(slots) && slots.length === DEFAULT_DOCK.length && slots[0] === "home") {
      const ids = slots.filter(id => id !== null);
      if (new Set(ids).size === ids.length && ids.every(id => DOCK_CATALOG.some(tile => tile.id === id))) return slots;
    }
  } catch { /* Corrupt or old settings use the standard bar. */ }
  return [...DEFAULT_DOCK];
}

/** The destination already on the bar swaps with the target; a new one replaces it. */
export function putDockTile(slots: DockSlots, id: string | null, at: number): DockSlots {
  if (!Number.isInteger(at) || at < 1 || at >= slots.length || id === "home" ||
      (id !== null && !DOCK_CATALOG.some(tile => tile.id === id))) return slots;
  const next = [...slots];
  const from = id === null ? -1 : slots.indexOf(id);
  if (from >= 0) next[from] = slots[at] ?? null;
  next[at] = id;
  return next;
}

/** The full width of a slot is a drop target, including the gap on either side. */
export function nearestDockSlot(x: number, y: number, box: { left: number; top: number; width: number; height: number }): number | null {
  if (box.width <= 0 || box.height <= 0 || x < box.left - 10 || x > box.left + box.width + 10 ||
      y < box.top - 14 || y > box.top + box.height + 14) return null;
  const index = Math.max(0, Math.min(4, Math.floor((x - box.left) * 5 / box.width)));
  return index === 0 ? null : index;
}

export function dockTiles(slots: DockSlots, allowed: (href: string) => boolean): (DockTile | null)[] {
  return slots.map(id => {
    const tile = DOCK_CATALOG.find(item => item.id === id);
    // Nothing to navigate to, but position 5 must stay position 5.
    return tile && allowed(tile.href) ? tile : null;
  });
}

export function currentDockTile(tiles: (DockTile | null)[], place: PlaceId | null, pathname: string, search: string) {
  // A specific tool wins over its parent place; never light up two destinations.
  const current = { pathname, search };
  return tiles.find(tile => {
    if (!tile?.href.includes("?")) return false;
    const standalone = toolRoutes.get(tile.href);
    return isCurrentDestination(tile.href, current) || (standalone && isCurrentDestination(standalone, current));
  })?.id ?? place;
}

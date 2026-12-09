import type { DashboardWidgetType } from "./catalog";
import { nearestDockSlot } from "../nav/phone-dock";

/** Optional non-board destination. Accepting a drop must not rearrange Home. */
export const HOME_WIDGET_DROP = "vantage:home-widget-drop";
export type HomeWidgetDrop = { id: string; type: DashboardWidgetType };

/** Use the same forgiving slot boundaries as the editor, including padding.
 * The caption and fixed Home slot shield the board but never accept a drop. */
export function widgetDockTargetAt(x: number, y: number): Element | null {
  const strip = document.querySelector<HTMLElement>("[data-home-dock-target]");
  if (!strip) return null;
  const at = nearestDockSlot(x, y, strip.getBoundingClientRect());
  if (at !== null) return strip.querySelector(`[data-phone-dock-slot="${at}"]`);
  const shell = strip.parentElement;
  const box = shell?.getBoundingClientRect();
  return box && box.width > 0 && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom ? strip : null;
}

export function offerWidgetDrop(hit: Element | null, widget: HomeWidgetDrop): boolean {
  const target = hit?.closest("[data-home-widget-drop-target]");
  return Boolean(target && !target.dispatchEvent(new CustomEvent<HomeWidgetDrop>(HOME_WIDGET_DROP, {
    bubbles: true, cancelable: true, detail: widget,
  })));
}

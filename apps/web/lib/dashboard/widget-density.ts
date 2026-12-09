import type { WidgetSizeKey } from "./catalog";

// Use the member's saved shape, not the stretched width of the last card in a
// row or the single column on a phone. Never truncate the underlying payload.
const rowsBySize = { s: 1, m: 2, l: 4, xl: 6 } satisfies Record<WidgetSizeKey, number>;

export function widgetRows<T>(items: readonly T[], size: WidgetSizeKey): T[] {
  return items.slice(0, rowsBySize[size]);
}

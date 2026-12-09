import { describe, expect, it } from "vitest";
import { DEFAULT_DOCK, currentDockTile, dockTiles, nearestDockSlot, putDockTile, readDockSlots, WIDGET_SHORTCUTS } from "./phone-dock";
import { PRODUCT_HUBS } from "./hubs";
import { DASHBOARD_WIDGET_TYPES } from "../dashboard/catalog";

describe("phone bar", () => {
  it("keeps all five places for a new member or corrupt/unknown device preference", () => {
    for (const raw of [null, "{", "[]", '["home","team","team",null,null]', '["home",null,null,null,"https://outside.test"]'])
      expect(readDockSlots(raw)).toEqual(DEFAULT_DOCK);
  });
  it("accepts empty slots; preserves a displaced shortcut when two slots swap", () => {
    const changed = putDockTile(DEFAULT_DOCK, "calendar_today", 2);
    const swapped = putDockTile(changed, "calendar_today", 4);
    expect(swapped).toEqual(["home", "competition", "business", "build", "calendar_today"]);
    expect(readDockSlots(JSON.stringify(putDockTile(swapped, null, 2)))).toEqual(["home", "competition", null, "build", "calendar_today"]);
    expect(putDockTile(swapped, "calendar_today", 0)).toEqual(swapped);
    expect(putDockTile(swapped, "home", 2)).toEqual(swapped);
    expect(putDockTile(swapped, "not-a-widget", 3)).toEqual(swapped);
  });
  it("only offers real Home widget types and real hub tabs", () => {
    for (const tile of WIDGET_SHORTCUTS) {
      expect(DASHBOARD_WIDGET_TYPES).toContain(tile.id);
      const url = new URL(tile.href, "https://vantage.example");
      expect(PRODUCT_HUBS.find(hub => hub.href === url.pathname)?.tabs.some(tab => tab.id === url.searchParams.get("tab")), tile.label).toBe(true);
    }
  });
  it("filters inaccessible destinations and highlights the tool before its parent", () => {
    const saved = putDockTile(DEFAULT_DOCK, "calendar_today", 4);
    const tiles = dockTiles(saved, () => true);
    expect(currentDockTile(tiles, "team", "/team", "?orgId=x&tab=calendar")).toBe("calendar_today");
    expect(currentDockTile(tiles, "team", "/team/calendar", "?orgId=x")).toBe("calendar_today");
    const matches = dockTiles(putDockTile(DEFAULT_DOCK, "match_schedule", 4), () => true);
    expect(currentDockTile(matches, "competition", "/schedule", "?orgId=x")).toBe("match_schedule");
    const limited = dockTiles(saved, href => !href.includes("?tab=calendar"));
    expect(limited).toHaveLength(5);
    expect(limited[4]).toBeNull();
    expect(dockTiles(putDockTile(saved, null, 1), () => true).map(tile => tile?.id ?? null))
      .toEqual(["home", null, "team", "build", "calendar_today"]);
    expect(currentDockTile(limited, "team", "/team", "?tab=attendance")).toBe("team");
  });
  it("snaps on both sides of each gap, never over Home or outside the bar", () => {
    const box = { top: 400, left: 20, width: 300, height: 60 };
    expect(nearestDockSlot(80, 391, box)).toBe(1);
    expect(nearestDockSlot(139, 462, box)).toBe(1);
    expect(nearestDockSlot(140, 462, box)).toBe(2);
    expect(nearestDockSlot(324, 463, box)).toBe(4);
    expect(nearestDockSlot(43, 416, box)).toBeNull();
    expect(nearestDockSlot(140, 330, box)).toBeNull();
  });
});

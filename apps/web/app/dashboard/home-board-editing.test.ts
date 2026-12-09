import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type * as UI from "../../components/ui";
import { applyWidgetSize, catalogEntry, defaultDashboardLayoutForAudience, inferWidgetSize, validateDashboardLayout, type WidgetSizeKey } from "../../lib/dashboard/catalog";
import { displayBoard, readingOrder, snapBoardDrop } from "../../lib/dashboard/board-order";
import { cellBox } from "../../lib/dashboard/grid-drag";
import { DashboardCardSheet } from "./dashboard-customize-sheet";
import { DashboardEditDock } from "./dashboard-edit-dock";
import { DashboardGridItem } from "./dashboard-grid-item";
import { resolveGrid } from "./dashboard-canvas";
import { ExtraWidgetView } from "./widgets/extra-widget-view";
import { DashboardHomeTasks } from "./dashboard-home-tasks";

// Only the portal is replaced. Render the real card, inspector controls, dock
// and live widget contents without a browser, network request, or database.
vi.mock("../../components/ui", async (original) => ({
  ...await original<typeof UI>(),
  Modal: ({ children }: { children: ReactNode }) => children,
}));

const noop = () => {};
const actions = (html: string) => html.match(/<(?:button|select|input|summary|a)\b/g)?.length ?? 0;
const stock = defaultDashboardLayoutForAudience("student");

describe("phone placement from saved sizes and actual drawn bounds", () => {
  it("pairs explicit small tiles, leaving stock and zoomed-in cards readable", () => {
    const saved = stock.map((card, i) => i < 2 ? { ...applyWidgetSize(card, "s"), config: { fixedSize: true } } : card);
    const grid = resolveGrid(350, saved);
    const drawn = displayBoard(saved, grid.cols, grid.phoneTiles);
    expect(drawn.map(({ x, w }) => [x, w])).toEqual([[0, 1], [1, 1], [0, 2]]);
    expect(drawn[0]!.y).toBe(drawn[1]!.y);
    expect(resolveGrid(310, saved).cols).toBe(1);
    expect(resolveGrid(350, stock).cols).toBe(1);
    const result = validateDashboardLayout(JSON.parse(JSON.stringify(saved)), "owner");
    expect(result.ok && result.layout.map(({ w }) => w)).toEqual([3, 3, 6]);
  });
  it("uses a natural-height neighbour and holds its insertion side through midpoint jitter", () => {
    const phone = displayBoard(stock, 1);
    const [first, second, third] = readingOrder(phone) as [string, string, string];
    const boxes = new Map([
      [first, { left: 0, top: 0, width: 350, height: 110 }],
      [second, { left: 0, top: 122, width: 350, height: 228 }],
      [third, { left: 0, top: 362, width: 350, height: 85 }],
    ]);
    const grid = { width: 350, cols: 1, rowHeight: 78, gap: 12 };
    const before = snapBoardDrop(phone, third, { x: 357, y: 190 }, grid, undefined, boxes);
    expect(before.order).toEqual([first, third, second]);
    expect(snapBoardDrop(phone, third, { x: 357, y: 239 }, grid, before, boxes)).toEqual(before);
    expect(snapBoardDrop(phone, third, { x: 357, y: 260 }, grid, before, boxes).order).toEqual([first, second, third]);
  });
});

describe("initial Home customization controls (three live stock cards)", () => {
  it.each([
    { width: 375, admin: false, before: 17 }, { width: 1280, admin: false, before: 20 },
    { width: 375, admin: true, before: 18 }, { width: 1280, admin: true, before: 21 },
  ])("reduces $before controls at $width px (admin=$admin) to seven", ({ width, admin, before }) => {
    const grid = resolveGrid(width);
    // Baseline: On Home + Add tabs, row size (multi-column only), up/down/remove,
    // tidy/preview/reset (+ share for admins), cancel/undo/done. Count disabled
    // affordances too: a first row still showed a disabled up arrow.
    expect(2 + stock.length * (grid.cols === 1 ? 3 : 4) + (admin ? 4 : 3) + 3).toBe(before);
    const cards = displayBoard(stock, grid.cols).map(item => {
      const saved = stock.find(row => row.i === item.i)!;
      const html = renderToStaticMarkup(createElement(DashboardGridItem, {
        item, label: catalogEntry(item.type)!.label, box: cellBox(item, width, grid.cols, grid.rowHeight, grid.margin[0]),
        orgId: "test", currentSize: inferWidgetSize(saved), editing: true, isDragging: false, isGrabbed: false,
        saving: false, onSelect: noop, suppressClickRef: { current: false }, onCardPointerDown: noop,
        onHandlePointerDown: noop, onDragPointerMove: noop, onDragPointerUp: noop, onDragPointerCancel: noop, onHandleKeyDown: noop,
      }));
      expect(html).toContain(`data-widget-size="${inferWidgetSize(saved)}"`);
      // Real widget links/forms are inert in Edit. Count the editor controls, not task data.
      expect(html).toMatch(/class="dash-widget-hit" inert=""/);
      return actions(html.split('<div class="dash-widget-hit"')[0]!);
    });
    const toolbar = renderToStaticMarkup(createElement(DashboardEditDock, {
      saving: false, libraryOpen: false, canShareOrg: admin, canUndo: false, canRedo: false,
      onCancel: noop, onUndo: noop, onRedo: noop, onToggleLibrary: noop, onTidy: noop, onPreview: noop,
      onReset: noop, onSaveOrg: noop, onDone: noop,
    }));
    expect(cards).toEqual([1, 1, 1]);
    expect(actions(toolbar)).toBe(4);
    expect(cards.reduce((a, b) => a + b, actions(toolbar))).toBe(7);
  });

  it("offers a non-drag move and resize at either end of the board, including on a phone", () => {
    for (const index of [0, 2]) {
      const html = renderToStaticMarkup(createElement(DashboardCardSheet, {
        item: stock[1]!, index, count: 3, onMove: noop, onSize: noop, onDefaultSize: noop,
        onAlways: noop, onRemove: noop, onClose: noop,
      }));
      expect(html).toContain(index === 0 ? 'disabled="">Move earlier' : 'disabled="">Move later');
      expect(html).toContain(index === 0 ? 'type="button">Move later' : 'type="button">Move earlier');
      expect(html).toContain("Small</button>");
      expect(html).toContain("Extra large</button>");
      expect(html).toContain("Remove from board");
    }
  });
});

const list = Array.from({ length: 6 }, (_, index) => ({
  id: `test-${index}`, title: `Fixture ${index + 1}`, startsAt: "2026-03-20T14:00:00Z", endsAt: "2026-03-20T15:00:00Z",
  status: "todo", matchKey: `match-${index}`, compLevel: "qm", matchNumber: index + 1,
}));

describe("saved size changes the actual contents of a live widget", () => {
  it.each<[WidgetSizeKey, number]>([["s", 1], ["m", 2], ["l", 4], ["xl", 6]])("%s shows up to %i records", (size, count) => {
    for (const type of ["calendar_today", "match_schedule"] as const) {
      const html = renderToStaticMarkup(createElement(ExtraWidgetView, { size, type, orgId: "o",
        payload: { type, status: "live", updatedAt: "now", data: { items: list } },
      }));
      expect(html.match(/<li\b/g)).toHaveLength(count);
      if (type === "calendar_today") {
        expect(html).toContain(`Fixture ${count}`);
        expect(html).not.toContain(`Fixture ${count + 1}`);
        expect(html).toContain(`data-size="${size}"`);
        expect(html.match(/<time\b/g)).toHaveLength(count);
      }
    }
    const tasks = renderToStaticMarkup(createElement(DashboardHomeTasks, {
      size, role: "viewer", orgId: "o", payload: { type: "team_todos", status: "live", updatedAt: "now", data: { items: list } },
    }));
    expect(tasks.match(/<li\b/g)).toHaveLength(Math.min(5, count));
    expect(list).toHaveLength(6);
  });
});

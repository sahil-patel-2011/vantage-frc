"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import type { DashboardWidgetLayout } from "../../lib/dashboard/catalog";

/** CSS order/grid changes have no interpolated position. Give displaced cards a
 * short settle; measure the settled offsets, never an in-flight transform. */
export function useBoardReflow(root: RefObject<HTMLElement | null>, layout: DashboardWidgetLayout[], editing: boolean, width: number) {
  const previous = useRef(new Map<HTMLElement, { x: number; y: number }>());
  const previousWidth = useRef(width);
  const animations = useRef(new Map<HTMLElement, Animation>());
  useLayoutEffect(() => {
    const active = animations.current;
    if (!editing) {
      active.forEach(animation => animation.cancel());
      active.clear();
      previous.current.clear();
      return;
    }
    const motion = previousWidth.current === width && document.documentElement.dataset.motion !== "reduced"
      && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    previousWidth.current = width;
    const next = new Map<HTMLElement, { x: number; y: number }>();
    for (const card of root.current?.querySelectorAll<HTMLElement>(".dash-pgrid > [data-widget-id]") ?? []) {
      const x = card.offsetLeft, y = card.offsetTop;
      const from = previous.current.get(card);
      next.set(card, { x, y });
      if (!from || (from.x === x && from.y === y)) continue;
      active.get(card)?.cancel();
      if (!motion || card.classList.contains("is-dragging") || !card.animate) continue;
      // A quick drag across many rows should not send whole cards flying.
      const dx = from.x - x, dy = from.y - y;
      const scale = Math.min(1, 24 / Math.hypot(dx, dy));
      const animation = card.animate([{ translate: `${dx * scale}px ${dy * scale}px` }, { translate: "0 0" }], {
        duration: 150, easing: "cubic-bezier(.2,.8,.2,1)",
      });
      active.set(card, animation);
      animation.onfinish = () => { if (active.get(card) === animation) active.delete(card); };
    }
    previous.current = next;
  }, [root, layout, editing, width]);
}

"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useDismiss } from "../../hooks/use-dismiss";
import "./page-options.css";

/**
 * A disclosure for controls that do not fit the toolbar.
 *
 * DEPRECATED 2026-10-26 as the page-header overflow named "Page options".
 * Page and card toolbars use PageToolbar, which files extra actions under More.
 * This menu remains for surfaces that still mount their own extra controls.
 */
export function PageOptions({ children, label = "Page options" }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const close = (): false | void => {
    // Portalled menus and dialogs own dismissal until their layer has closed.
    const node = ref.current;
    const layer = document.activeElement?.closest('[role="dialog"],[role="menu"],dialog[open]');
    if (layer && !layer.contains(node)) return false;
    if (node?.contains(document.activeElement)) node.querySelector("summary")?.focus();
    node?.removeAttribute("open");
    setOpen(false);
  };
  const ref = useDismiss<HTMLDetailsElement>(open, close);
  const panelRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current, panel = panelRef.current;
    if (!open || !root || !panel) return;
    // More is not always at the right edge: it can sit left of Save, or at the
    // start of an embedded toolbar. Keep the whole panel reachable at either edge.
    const align = () => {
      const right = root.getBoundingClientRect().right;
      const panelRight = Math.min(document.documentElement.clientWidth - 8, Math.max(right, 8 + panel.offsetWidth));
      panel.style.right = `${right - panelRight}px`;
    };
    align();
    window.addEventListener("resize", align);
    window.addEventListener("scroll", align, true);
    return () => {
      window.removeEventListener("resize", align);
      window.removeEventListener("scroll", align, true);
      panel.style.removeProperty("right");
    };
  }, [open, ref]);
  return (
    <details ref={ref} className="page-options" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary aria-controls={panelId} aria-expanded={open} onKeyDown={event => {
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        ref.current?.setAttribute("open", "");
        panelRef.current?.querySelector<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), summary')?.focus({ preventScroll: true });
      }}><span>{label}</span><span aria-hidden="true">•••</span></summary>
      <div ref={panelRef} id={panelId} className="page-options-panel" role="group" aria-label={label}>{children}</div>
    </details>
  );
}

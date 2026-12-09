"use client";

import { useEffect } from "react";
import { duplicateNextActions } from "../lib/nav/next-action-duplicates";

/** The row is labelled on most pages and only classed (`sched-next-actions`) on a few. */
const SECTION = 'section[aria-label="Next actions"], section[class*="next-actions"]';
const ACTION = "a.edc-next-action[href], li > a.app-button[href]";
const CONTROL = 'a[href],button,input,select,textarea,summary,[role="button"],[tabindex="0"]';
const KEEP = `${CONTROL},[role="status"],[role="alert"],progress`;
const UNAVAILABLE = '[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],.sr-only';

function onScreen(element: HTMLElement): boolean {
  const closed = element.closest("details:not([open])");
  if (closed && !closed.querySelector(":scope > summary")?.contains(element)) return false;
  return !element.closest(UNAVAILABLE) && element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible";
}

/** Downloads, links that open another window and menu triggers are different operations. */
function navigation(link: HTMLAnchorElement): string {
  if (!link.getAttribute("href")?.trim() || link.getAttribute("href") === "#" ||
    (link.target && link.target !== "_self") || link.matches("[download],[aria-controls],[aria-haspopup],[data-full-reload]") ||
    (link.hasAttribute("role") && link.getAttribute("role") !== "link")) return "";
  return link.href;
}

/** Marks repeated next actions (and a row left with none) so system.css can hide them. */
function markDuplicates(main: HTMLElement, inAppShell: boolean) {
  // Measure the authored layout, not our last result. A resize or a change of
  // team can make a previously hidden action the only usable way in.
  for (const el of main.querySelectorAll("[data-repeat], [data-all-repeats]")) {
    el.removeAttribute("data-repeat");
    el.removeAttribute("data-all-repeats");
  }
  const sections = [...main.querySelectorAll<HTMLElement>(SECTION)];
  if (!sections.length) return;
  const offered = [...main.querySelectorAll<HTMLAnchorElement>("a[href]")]
    .filter(link => !link.closest(`${SECTION},details,[role="menu"],[role="dialog"],dialog,.breadcrumbs`) && onScreen(link))
    .map(navigation);
  const repeats: HTMLElement[] = [];
  const empty: HTMLElement[] = [];
  for (const section of sections) {
    if (!onScreen(section) || section.closest('dialog,[role="dialog"]')) continue;
    const actions = [...section.querySelectorAll<HTMLAnchorElement>(ACTION)].filter(link => link.closest(SECTION) === section && onScreen(link));
    if (!actions.length) continue;
    const repeated = duplicateNextActions(actions.map(navigation), offered, window.location.href, inAppShell);
    actions.forEach((link, i) => {
      if (!repeated[i] || link.contains(document.activeElement)) return;
      const row = link.closest("li");
      repeats.push(row && row.querySelectorAll(KEEP).length === 1 ? row : link);
    });
    if (repeated.every(Boolean) && !section.contains(document.activeElement) &&
      [...section.querySelectorAll(KEEP)].every(control => actions.some(link => link === control))) empty.push(section);
  }
  // Batch the writes after measuring every section; hiding one item doesn't
  // change which other links were visible for this pass.
  for (const el of repeats) el.setAttribute("data-repeat", "");
  for (const section of empty) section.setAttribute("data-all-repeats", "");
}

/**
 * Mounted once in the app shell. Pages load their data after they render, so the row is
 * checked again whenever the page's content changes, not only on navigation.
 */
export function NextActionsDedupe({ routeKey, inAppShell = true }: { routeKey: string; inAppShell?: boolean }) {
  useEffect(() => {
    let timer: number | undefined;
    const run = () => {
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        // Looked up each time: a navigation replaces the page's <main>.
        const main = document.querySelector<HTMLElement>("main");
        if (main) markDuplicates(main, inAppShell);
      }, 60);
    };
    run();
    // A live clock changing text isn't a new command. Our two marker attributes
    // are intentionally not observed.
    const relevant = `${SECTION},${CONTROL}`;
    const touchesControls = (node: Node) => node instanceof Element && (node.matches(relevant) || !!node.querySelector(relevant));
    const observer = new MutationObserver(records => {
      if (records.some(record => record.type === "attributes" ? record.attributeName === "href" || touchesControls(record.target)
        : [...record.addedNodes, ...record.removedNodes].some(touchesControls))) run();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true,
      attributeFilter: ["href", "hidden", "inert", "aria-hidden", "aria-disabled", "download", "target", "open"] });
    const leaveAction = (e: FocusEvent) => { if (e.target instanceof Element && e.target.closest(SECTION)) run(); };
    document.addEventListener("focusout", leaveAction);
    window.addEventListener("resize", run);
    return () => {
      observer.disconnect();
      document.removeEventListener("focusout", leaveAction);
      window.removeEventListener("resize", run);
      window.clearTimeout(timer);
    };
  }, [routeKey, inAppShell]);
  return null;
}

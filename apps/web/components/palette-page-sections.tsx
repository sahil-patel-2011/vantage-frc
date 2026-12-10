"use client";

import { useEffect, useState } from "react";

function visible(heading: HTMLElement) {
  return heading.isConnected && !heading.closest('[hidden],[inert],[aria-hidden="true"],[role="dialog"],dialog,nav,.sr-only') &&
    heading.getClientRects().length > 0 && getComputedStyle(heading).visibility === "visible" &&
    !heading.closest("details:not([open])");
}

/** A local outline, never an index of hidden tools or records from other pages. */
export function PalettePageSections({ onClose }: { onClose: () => void }) {
  const [sections, setSections] = useState<{ heading: HTMLElement; label: string }[]>([]);
  useEffect(() => {
    // The feature may replace its loading <main> without a route change.
    const root = document.getElementById("main-content") ?? document.body;
    let frame = 0;
    const read = () => {
      frame = 0;
      const seen = new Set<string>();
      const rows = [...root.querySelectorAll<HTMLElement>("main h2,main h3")].flatMap(heading => {
        if (!visible(heading)) return [];
        const label = heading.innerText.replace(/\s+/g, " ").trim();
        if (!label || seen.has(label)) return [];
        seen.add(label);
        return [{ heading, label }];
      });
      setSections(old => old.length === rows.length && old.every((v,i) => v.heading === rows[i]?.heading && v.label === rows[i]?.label) ? old : rows);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(read); };
    const touchesHeading = (node:Node) => node instanceof Element && (node.matches("h2,h3") || Boolean(node.querySelector("h2,h3")));
    const observer = new MutationObserver(records => {
      if (records.some(r => r.target.parentElement?.closest("h2,h3") ||
        (r.target instanceof Element && r.target.matches("h2,h3")) ||
        (r.type === "attributes" ? touchesHeading(r.target) : [...r.addedNodes,...r.removedNodes].some(touchesHeading)))) schedule();
    });
    read();
    observer.observe(root, { subtree: true, childList: true, characterData:true, attributes: true, attributeFilter: ["hidden", "aria-hidden", "open", "inert","style","class"] });
    window.addEventListener("resize", schedule);
    return () => { observer.disconnect(); window.removeEventListener("resize", schedule); cancelAnimationFrame(frame); };
  }, []);
  if (sections.length < 3) return null;
  return <details className="palette-page-sections">
    <summary>On this page</summary>
    <div role="group" aria-label="Jump to a section">
      {sections.map(({ heading, label }) => <button key={label} type="button" onClick={() => {
        if (!visible(heading)) return;
        onClose();
        requestAnimationFrame(() => {
          if (!visible(heading)) return;
          if (!heading.hasAttribute("tabindex")) {
            heading.tabIndex = -1;
            heading.addEventListener("blur", () => heading.removeAttribute("tabindex"), { once: true });
          }
          heading.focus({ preventScroll: true });
          heading.scrollIntoView({ block: "start", behavior: "instant" });
        });
      }}>{label}</button>)}
    </div>
  </details>;
}

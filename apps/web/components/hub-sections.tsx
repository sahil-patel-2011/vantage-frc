"use client";

import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./icon";
import { islandTabIsActive } from "./app-shell-model";
import { useDismiss } from "../hooks/use-dismiss";
import { pathAllowedByHubAccess, pathAllowedBySponsors, type ClientHubAccessRow } from "../lib/nav/hub-access-filter";
import type { HubMoreToolsGroup } from "../lib/nav/hub-more-tools";
import { hubById, type ProductHubDef } from "../lib/nav/hubs";
import { mainMenuSearch } from "../lib/nav/main-menu";
import { placeNavigation } from "../lib/nav/place-navigation";
import { PLACES } from "../lib/nav/places";
import { withOrgHref } from "../lib/nav/product-nav";
import { URL_CHANGE_EVENT } from "../lib/nav/url-change";

const PLACE_IDS = new Set<string>(PLACES.map((place) => place.id));

/**
 * A place's sections, under its title: at most four (Competition is Scout · Match plan · Event
 * day). The same list the sidebar and the phone menu hold, so a
 * section is one tap from its place on every screen size. Every other tool in the place is one
 * tap further, in More tools, grouped under its section; search finds them too.
 */
export function HubSections({ hubId, orgId, hubAccess, sponsorsAllowed }: {
  hubId: ProductHubDef["id"];
  orgId: string | null;
  hubAccess: ClientHubAccessRow[] | null;
  sponsorsAllowed: boolean | null;
}) {
  const pathname = usePathname() ?? "";
  // The hub switches tabs by rewriting the address; follow it so the current section moves too.
  // Null until the address is read: the server render would otherwise mark the default section.
  const [search, setSearch] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const read = () => setSearch(window.location.search);
    read();
    window.addEventListener(URL_CHANGE_EVENT, read);
    window.addEventListener("popstate", read);
    return () => {
      window.removeEventListener(URL_CHANGE_EVENT, read);
      window.removeEventListener("popstate", read);
    };
  }, [pathname]);
  // On a phone the row scrolls sideways: keep the section you are in where you can see it.
  useEffect(() => {
    if (search === null) return;
    const current = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const row = navRef.current;
    if (!current || !row || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = Math.max(0, current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2);
  }, [search]);
  const allowed = (href: string) => pathAllowedByHubAccess(href, hubAccess) && pathAllowedBySponsors(href, sponsorsAllowed);
  const hub = hubById(hubId);
  const nav = placeNavigation(hubId, allowed);
  if (!nav) return null;
  const { sections: rowItems, more } = nav;
  const activeSearch = search === null ? null : mainMenuSearch(pathname, search, allowed);
  return (
    // A place's row is drawn in the sidebar on a computer (app-shell-sidebar), so this one is for
    // phones and the collapsed sidebar; AI and Media are not places and keep theirs everywhere.
    <div className="workspace-hub-bar" data-in-sidebar={PLACE_IDS.has(hubId) || undefined}>
      {rowItems.length ? (
        <nav ref={navRef} className="workspace-hub-sections" aria-label={`${nav.label} sections`}>
          {rowItems.map((item) => (
            <a key={item.href} href={withOrgHref(item.href, orgId)}
              aria-current={activeSearch !== null && islandTabIsActive(pathname, activeSearch, item.href) ? "page" : undefined}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </a>
          ))}
        </nav>
      ) : null}
      {more.length ? <HubMoreTools groups={more} orgId={orgId} placeLabel={hub.label} /> : null}
    </div>
  );
}

/** The rest of a place's tools in one panel: beside the section row, or under the place in the sidebar. */
export function HubMoreTools({ groups, orgId, placeLabel, className, isCurrent }: {
  groups: HubMoreToolsGroup[]; orgId: string | null; placeLabel: string;
  className?: string;
  /** Marks the tool you are on. */
  isCurrent?: (href: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const close = () => {
    const node = ref.current;
    if (node?.contains(document.activeElement)) node.querySelector("summary")?.focus();
    node?.removeAttribute("open");
    setOpen(false);
  };
  const ref = useDismiss<HTMLDetailsElement>(open, close);
  return (
    <details ref={ref} className={["workspace-hub-more", className].filter(Boolean).join(" ")} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary aria-controls={panelId} aria-expanded={open}>
        <Icon name="grid" />
        <span>More tools</span>
      </summary>
      <div id={panelId} className="workspace-hub-more-panel" role="group" aria-label={`More ${placeLabel} tools`}>
        {groups.map((group) => (
          <ul key={group.id} aria-label={group.label}>
            <li aria-hidden="true" className="workspace-hub-more-label">{group.label}</li>
            {group.tools.map((tool) => (
              <li key={tool.id}>
                {/* The panel stays put across a soft navigation, so picking a tool closes it. */}
                <a href={withOrgHref(tool.href, orgId)} aria-current={isCurrent?.(tool.href) ? "page" : undefined}
                  onClick={close}>{tool.label}</a>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </details>
  );
}

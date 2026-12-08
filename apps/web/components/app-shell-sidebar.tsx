"use client";

import { Fragment } from "react";
import { Icon } from "./icon";
import { VantageMark } from "./vantage-mark";
import { islandTabIsActive } from "./app-shell-model";
import { withOrgHref } from "../lib/nav/product-nav";
import { mainMenuSearch } from "../lib/nav/main-menu";
import { moreToolIsOpen, placeNavigation, type PlaceNavigation } from "../lib/nav/place-navigation";
import type { Place, PlaceId } from "../lib/nav/places";
import { placeShortcutLabel } from "../lib/nav/place-shortcuts";
import type { PinDefinition } from "../lib/nav/pins";
import { tourTargetForHref } from "../lib/tour/tour-steps";
import { HubMoreTools } from "./hub-sections";

/**
 * The desktop sidebar, the one navigation column on a computer: the team you're in, the five
 * places (the same five as the phone's bottom bar), the place you're in opened to its sections
 * and More tools, then your pins. A phone draws those sections as a row under the page title
 * instead. Ask AI is the search field; Settings, Help and Admin are in the account menu.
 */
export function AppShellSidebar({ places, currentPlace, pins, pathname, pathSearch, orgId, orgLabel, collapsed, onCollapse, onEditPins, allowed }: {
  places: Place[];
  currentPlace: PlaceId | null;
  /** Pins this team may open, less any pin to a place itself. */
  pins: PinDefinition[];
  pathname: string; pathSearch: string; orgId: string; orgLabel: string;
  collapsed: boolean; onCollapse: () => void; onEditPins: () => void; allowed: (href: string) => boolean;
}) {
  const activeSearch = mainMenuSearch(pathname, pathSearch, allowed);
  const open = currentPlace && currentPlace !== "home" ? placeNavigation(currentPlace, allowed) : null;
  // Pins never move: the list is the same on every page. A pin is marked current only when the
  // open place is not already marking the same page one line up.
  const pinned = new Set(pins.map((pin) => pin.href));
  const markedAbove = new Set(open ? open.sections.map((item) => item.href) : []);
  return <aside className="app-sidebar" aria-label="Sidebar" data-collapsed={collapsed}>
    <div className="app-sidebar-brand">
      <div className="app-sidebar-wordmark"><VantageMark size={30} /><span>Vantage</span></div>
      <button type="button" onClick={onCollapse} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}><Icon name="sidebar" /></button>
    </div>
    <div className="app-sidebar-team-context">
      <a className="app-sidebar-team" href={withOrgHref("/account/teams", orgId)} title="Your teams"><i><Icon name="users" /></i><span><strong>{orgLabel}</strong><small>{orgId ? "Switch team" : "Choose your team"}</small></span><Icon name="chevron" /></a>
    </div>
    <div className="app-sidebar-navigation">
      <nav className="app-sidebar-main app-sidebar-places" aria-label="Places">
        {places.map((place, index) => (
          <Fragment key={place.id}>
            <a href={withOrgHref(place.href, orgId)} title={`${place.label} (${placeShortcutLabel(index)})`} data-tour={tourTargetForHref(place.href)}
              aria-current={currentPlace === place.id ? "page" : undefined} data-open={open && currentPlace === place.id && !collapsed ? "true" : undefined}>
              <Icon name={place.icon} /><span>{place.label}</span>
            </a>
            {open && currentPlace === place.id && !collapsed ? <SidebarPlaceSections nav={open} pathname={pathname} pathSearch={pathSearch} activeSearch={activeSearch} orgId={orgId} placeLabel={place.label} pinned={pinned} /> : null}
          </Fragment>
        ))}
      </nav>
      <nav className="app-sidebar-pins" aria-labelledby="app-sidebar-pins-label">
        <div className="app-sidebar-label-row">
          <p className="app-sidebar-label" id="app-sidebar-pins-label">Pinned</p>
          <button type="button" className="app-sidebar-edit" onClick={onEditPins} aria-label="Edit pinned places" title="Edit pinned places">
            <Icon name="pencil" />
          </button>
        </div>
        {pins.length > 0 ? pins.map((item) => <a key={item.href} href={withOrgHref(item.href, orgId)} title={item.label}
          aria-current={islandTabIsActive(pathname, activeSearch, item.href) && !(open && !collapsed && markedAbove.has(item.href)) ? "page" : undefined}>
          <Icon name={item.icon} /><span>{item.label}</span>
        </a>) : collapsed ? null : <button type="button" className="app-sidebar-pin-empty" onClick={onEditPins}><Icon name="plus" /><span>Pin a tool</span></button>}
      </nav>
    </div>
  </aside>;
}

/**
 * The open place's sections, then More tools as a panel beside the sidebar. A tool opened from
 * that panel joins the list while you are on it (unless it is pinned), so the sidebar always says
 * where you are.
 */
function SidebarPlaceSections({ nav, pathname, pathSearch, activeSearch, orgId, placeLabel, pinned }: {
  nav: PlaceNavigation; pathname: string; pathSearch: string; activeSearch: string; orgId: string; placeLabel: string;
  /** A pinned tool is already marked in Pinned, so it does not join the list as well. */
  pinned: ReadonlySet<string>;
}) {
  const isCurrent = (href: string) => moreToolIsOpen(pathname, pathSearch, href);
  const currentTool = nav.more.flatMap((group) => group.tools).find((tool) => isCurrent(tool.href));
  return (
    <nav className="app-sidebar-sections" aria-label={`${nav.label} sections`}>
      {nav.sections.map((item) => (
        <a key={item.href} href={withOrgHref(item.href, orgId)}
          aria-current={!currentTool && islandTabIsActive(pathname, activeSearch, item.href) ? "page" : undefined}>
          <span>{item.label}</span>
        </a>
      ))}
      {currentTool && !pinned.has(currentTool.href) ? (
        <a href={withOrgHref(currentTool.href, orgId)} aria-current="page"><span>{currentTool.label}</span></a>
      ) : null}
      {nav.more.length ? (
        <HubMoreTools groups={nav.more} orgId={orgId || null} placeLabel={placeLabel} className="app-sidebar-more" isCurrent={isCurrent} />
      ) : null}
    </nav>
  );
}

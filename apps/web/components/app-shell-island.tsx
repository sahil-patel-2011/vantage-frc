"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "./icon";
import { withOrgHref } from "../lib/nav/product-nav";
import type { DockTile } from "../lib/nav/phone-dock";
import { tourTargetForHref } from "../lib/tour/tour-steps";

/**
 * The phone's bottom bar. Defaults to the five places; members may trade slots for their
 * regular tasks, without changing their team's Home or their desktop pins.
 */
export function AppShellIsland({
  orgId,
  places,
  currentPlace,
  unreadMessages,
  locationKey,
}: {
  orgId: string;
  /** The places this person may open, in order. */
  places: (DockTile | null)[];
  currentPlace: string | null;
  locationKey?: string;
  /** Team chat's unread count, shown on Team (chat lives there). */
  unreadMessages: number;
}) {
  const pathname = usePathname() ?? "";
  /**
   * The tab just tapped, until the page it opens arrives. On venue Wi-Fi a tap used to change
   * nothing for seconds (same URL, same highlighted tab), so people tapped again or gave up.
   */
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  useEffect(() => {
    setPendingHref(null);
  }, [pathname, currentPlace, locationKey]);
  useEffect(() => {
    if (!pendingHref) return;
    // A navigation that never lands (offline, an error page) must not leave the tab pulsing.
    const timer = window.setTimeout(() => setPendingHref(null), 12_000);
    return () => window.clearTimeout(timer);
  }, [pendingHref]);

  const chatSlot = places.some(tile => tile?.id === "team_chat") ? "team_chat" : "team";
  return (
    <nav className="soft-island" data-testid="soft-island" data-tour="island" aria-label="Places" data-count={places.length}>
      {places.map((place, at) => {
        if (!place) return <span key={`empty-${at}`} className="phone-dock-empty-slot" aria-hidden="true" />;
        const current = currentPlace === place.id;
        const pending = pendingHref === place.href && !current;
        const unread = place.id === chatSlot && unreadMessages >= 1 ? unreadMessages : 0;
        return (
          <a
            key={place.id}
            data-tour={tourTargetForHref(place.href)}
            aria-label={unread ? `${place.label}, ${unread} unread messages` : place.label}
            aria-current={current ? "page" : undefined}
            aria-busy={pending ? true : undefined}
            data-pending={pending ? "true" : undefined}
            href={withOrgHref(place.href, orgId)}
            onClick={(event) => {
              if (current || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              setPendingHref(place.href);
            }}
          >
            <Icon name={place.icon} />
            <span>{place.shortLabel}</span>
            {unread ? <b className="soft-island-badge">{unread > 99 ? "99+" : unread}</b> : null}
          </a>
        );
      })}
    </nav>
  );
}

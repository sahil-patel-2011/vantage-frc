"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { DEFAULT_DOCK, DOCK_CATALOG, EDIT_DOCK, HOME_WIDGET_DRAG, currentDockTile, dockTiles, readDockSlots, sameDockSlots, type DockSlots } from "../lib/nav/phone-dock";
import type { Place, PlaceId } from "../lib/nav/places";
import { AppShellIsland } from "./app-shell-island";
import { Icon } from "./icon";
import { HOME_WIDGET_DROP, type HomeWidgetDrop } from "../lib/dashboard/widget-drop-target";
import "./home-dock-drop.css";

const Editor = dynamic(() => import("./phone-dock-editor").then(module => module.PhoneDockEditor), { ssr: false });

export function PersonalPhoneDock({ userId, orgId, places, currentPlace, pathname, search, unreadMessages, allowed }: {
  userId?: string | null; orgId: string; places: Place[]; currentPlace: PlaceId | null;
  pathname: string; search: string; unreadMessages: number; allowed: (href: string) => boolean;
}) {
  // Home boards may be shared; a student's personal shortcuts never belong to that board.
  const key = userId && orgId ? `vantage.phone-bar.v1:${userId}:${orgId}` : null;
  const [saved, setSaved] = useState<{ key: string; slots: DockSlots } | null>(null);
  const [editor, setEditor] = useState<{ key: string | null; baseline: DockSlots; tile?: string; slot?: number } | null>(null);
  const [dragTile, setDragTile] = useState<string | null>(null);
  useEffect(() => {
    setEditor(null);
    setDragTile(null);
    if (!key) return;
    const read = () => {
      try { setSaved({ key, slots: readDockSlots(localStorage.getItem(key)) }); }
      catch { setSaved(null); }
    };
    read();
    const sync = (event: StorageEvent) => { if (!event.key || event.key === key) read(); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  const slots = saved?.key === key && saved ? saved.slots : DEFAULT_DOCK;
  useEffect(() => {
    const edit = (event: Event) => {
      const requested: unknown = (event as CustomEvent).detail?.widgetType;
      const tile = DOCK_CATALOG.find(item => item.id === requested && allowed(item.href));
      if (requested && (!tile || !key)) return;
      event.preventDefault();
      setEditor({ key, baseline: slots, tile: tile?.id });
    };
    const tracking = (event: Event) => setDragTile((event as CustomEvent).detail ?? null);
    const drop = (event: Event) => {
      const el = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-phone-dock-slot]") : null;
      if (!el || !key) return;
      const tile = DOCK_CATALOG.find(item => item.id === (event as CustomEvent<HomeWidgetDrop>).detail?.type && allowed(item.href));
      if (!tile) return;
      const slot = Number(el.dataset.phoneDockSlot);
      if (!Number.isInteger(slot) || slot < 1 || slot >= slots.length) return;
      event.preventDefault();
      setEditor({ key, baseline: slots, tile: tile.id, slot });
    };
    window.addEventListener(EDIT_DOCK, edit);
    window.addEventListener(HOME_WIDGET_DRAG, tracking);
    window.addEventListener(HOME_WIDGET_DROP, drop);
    return () => {
      window.removeEventListener(EDIT_DOCK, edit);
      window.removeEventListener(HOME_WIDGET_DRAG, tracking);
      window.removeEventListener(HOME_WIDGET_DROP, drop);
    };
  }, [key, allowed, slots]);
  const tiles = sameDockSlots(slots, DEFAULT_DOCK) ? places : dockTiles(slots, allowed);
  return <>
    <AppShellIsland orgId={orgId} places={tiles} currentPlace={currentDockTile(tiles, currentPlace, pathname, search)}
      locationKey={`${pathname}:${search}`} unreadMessages={unreadMessages} />
    {key && pathname === "/dashboard" && DOCK_CATALOG.some(tile => tile.id === dragTile && allowed(tile.href)) &&
      <div className="home-dock-drop" aria-hidden="true">
        <small>Drop on a slot to pin. Home stays first.</small>
        <div data-home-dock-target="">{slots.map((id, at) => {
          const tile = DOCK_CATALOG.find(item => item.id === id && allowed(item.href));
          return <span key={at} data-home-widget-drop-target={at > 0 ? "" : undefined} data-phone-dock-slot={at}><Icon name={tile?.icon ?? "plus"} />{tile?.shortLabel ?? "Slot"}</span>;
        })}</div>
      </div>}
    {editor && editor.key === key && <Editor key={key} slots={editor.baseline} initialTile={editor.tile} initialSlot={editor.slot} allowed={allowed} canSave={!!key}
      onCancel={() => setEditor(null)} onSave={draft => {
        if (!key) return "Choose a team before saving your bottom bar.";
        try {
          if (!sameDockSlots(readDockSlots(localStorage.getItem(key)), editor.baseline))
            return "Your bar changed in another tab. Close this preview and reopen it to edit the latest bar.";
          localStorage.setItem(key, JSON.stringify(draft));
        } catch { return "This browser couldn't save the bar. Your previous layout is unchanged."; }
        setSaved({ key, slots: draft });
        setEditor(null);
        return null;
      }} />}
  </>;
}

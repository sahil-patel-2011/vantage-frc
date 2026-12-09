"use client";

import { useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { DEFAULT_DOCK, DOCK_CATALOG, nearestDockSlot, putDockTile, sameDockSlots, WIDGET_SHORTCUTS, type DockSlots } from "../lib/nav/phone-dock";
import { PLACES } from "../lib/nav/places";
import { Icon } from "./icon";
import { Button, Modal } from "./ui";
import "./phone-dock-editor.css";

export function PhoneDockEditor({ slots, initialTile, initialSlot, allowed, canSave, onCancel, onSave }: {
  slots: DockSlots; initialTile?: string; initialSlot?: number; allowed: (href: string) => boolean; canSave: boolean;
  onCancel: () => void; onSave: (slots: DockSlots) => string | null;
}) {
  const choices = WIDGET_SHORTCUTS.filter(tile => allowed(tile.href));
  const [picked, setPicked] = useState(initialTile ?? choices[0]?.id ?? "");
  const [draft, setDraft] = useState(() => initialTile && initialSlot != null ? putDockTile(slots, initialTile, initialSlot) : slots);
  const [status, setStatus] = useState(initialSlot != null && slots[initialSlot] === initialTile
    ? `Already in position ${initialSlot + 1}.` : "");
  const [over, setOver] = useState<number | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; pointer: number; x: number; y: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  const tileFor = (id: string | null) => DOCK_CATALOG.find(tile => tile.id === id && allowed(tile.href));
  const pickedTile = tileFor(picked);
  function place(id: string | null, at: number) {
    if (id && !tileFor(id)) return;
    setDraft(current => putDockTile(current, id, at));
    setStatus(id ? `${tileFor(id)?.label} in position ${at + 1}.` : `Position ${at + 1} cleared.`);
  }
  function start(event: PointerEvent<HTMLButtonElement>, id: string | null) {
    swallowClick.current = false;
    if (!id || id === "home" || !event.isPrimary || event.button !== 0 || !tileFor(id)) return;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { return; }
    drag.current = { id, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }
  function target(event: PointerEvent) {
    return strip.current ? nearestDockSlot(event.clientX, event.clientY, strip.current.getBoundingClientRect()) : null;
  }
  function move(event: PointerEvent) {
    const active = drag.current;
    if (active?.pointer !== event.pointerId) return;
    if (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 6) return;
    if (!active.moved) { active.moved = true; setDragId(active.id); }
    if (ghost.current) ghost.current.style.transform = `translate3d(${event.clientX}px,${event.clientY}px,0)`;
    setOver(target(event));
  }
  function end(event: PointerEvent, cancel = false) {
    const active = drag.current;
    if (active?.pointer !== event.pointerId) return;
    const at = target(event);
    if (!cancel && active.moved && at !== null) place(active.id, at);
    swallowClick.current = active.moved;
    drag.current = null;
    setDragId(null);
    setOver(null);
  }
  const tracking = {
    onPointerMove: move, onPointerUp: (e: PointerEvent) => end(e),
    onPointerCancel: (e: PointerEvent) => end(e, true),
    onLostPointerCapture: (e: PointerEvent) => end(e, true),
  };
  return <Modal open onClose={onCancel} title="Edit bottom bar" variant="sheet" scrollBody>
    <div className="phone-dock-editor">
      <label>Shortcut
        <select value={picked} onChange={event => { setPicked(event.target.value); setStatus(""); }}>
          <optgroup label="Home widgets">{choices.map(tile => <option key={tile.id} value={tile.id}>{tile.label}</option>)}</optgroup>
          <optgroup label="Places">{PLACES.filter(tile => tile.id !== "home" && allowed(tile.href)).map(tile =>
            <option key={tile.id} value={tile.id}>{tile.label}</option>)}</optgroup>
          <option value="">Empty slot</option>
        </select>
      </label>
      <p>{initialSlot != null ? "Save this preview, or tap a different position." :
        "Tap a position for the selected shortcut, or drag it there. Existing shortcuts swap places."}</p>
      {pickedTile && <button className="phone-dock-source" type="button" aria-label={`Drag ${pickedTile.label}, or tap a position below`}
        onPointerDown={event => start(event, pickedTile.id)} {...tracking}
        onClick={event => { if (!swallowClick.current || event.detail === 0) strip.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus(); }}>
        <Icon name={pickedTile.icon} /><strong>{pickedTile.label}</strong><Icon name="grip" />
      </button>}
      <div className="phone-dock-slots" ref={strip} role="group" aria-label="Bottom bar preview">
        {draft.map((id, at) => {
          const tile = tileFor(id);
          return <button key={at} type="button" disabled={at === 0} data-target={over === at || undefined}
            aria-label={`Position ${at + 1}: ${tile?.label ?? (id ? "Unavailable" : "Empty")}${at === 0 ? ", fixed" : ""}`}
            onPointerDown={event => start(event, id)} {...tracking}
            onClick={event => { if (!swallowClick.current || event.detail === 0) place(picked || null, at); }}>
            <Icon name={tile?.icon ?? "plus"} /><span>{tile?.shortLabel ?? (id ? "Restricted" : "Empty")}</span>
          </button>;
        })}
      </div>
      {typeof document !== "undefined" && createPortal(
        <div ref={ghost} className="phone-dock-ghost" hidden={!dragId} aria-hidden="true"><span>{tileFor(dragId)?.shortLabel}</span></div>,
        document.body,
      )}
      <p>{canSave ? "Home stays first. This bar is just for you on this device and team. It saves separately from Home." : "Choose a team before saving your bottom bar."}</p>
      <p role="status">{status}</p>
      <footer>
        <Button type="button" variant="ghost" disabled={sameDockSlots(draft, DEFAULT_DOCK)} onClick={() => { setDraft([...DEFAULT_DOCK]); setStatus("Default layout restored in preview."); }}>Reset</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="button" variant="primary" disabled={!canSave || sameDockSlots(draft, slots)} onClick={() => {
          const error = onSave(draft);
          if (error) setStatus(error);
        }}>Save bar</Button>
      </footer>
    </div>
  </Modal>;
}

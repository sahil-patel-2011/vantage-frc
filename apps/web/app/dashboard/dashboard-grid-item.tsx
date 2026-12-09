"use client";

import { memo, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { DashboardWidgetLayout, WidgetSizeKey } from "../../lib/dashboard/catalog";
import type { WidgetPayload } from "../../lib/dashboard/snapshot";
import { DashboardWidgetView } from "./widgets";
import { DashboardCardActions } from "./dashboard-quick-actions";

type Box = { left: number; top: number; width: number; height: number };

type DashboardGridItemProps = {
  item: DashboardWidgetLayout;
  box: Box;
  label: string;
  editing: boolean;
  isDragging: boolean;
  isGrabbed: boolean;
  selected?: boolean;
  saving: boolean;
  /** Just added — flashes once so you can see where it went. */
  isNew?: boolean;
  /** Why the normal Home leaves this card out, when it does. */
  hiddenNote?: string | null;
  currentSize: WidgetSizeKey;
  payload?: WidgetPayload;
  orgId: string;
  tbaConfigured?: boolean;
  canOpenTeamData?: boolean;
  onSelect: (id: string) => void;
  suppressClickRef: { current: boolean };
  onCardPointerDown: (event: PointerEvent<HTMLElement>, item: DashboardWidgetLayout) => void;
  onHandlePointerDown: (event: PointerEvent<HTMLButtonElement>, item: DashboardWidgetLayout) => void;
  onDragPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onDragPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onDragPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  onHandleKeyDown: (event: KeyboardEvent<HTMLButtonElement>, item: DashboardWidgetLayout) => void;
};

export const DashboardGridItem = memo(function DashboardGridItem({
  item,
  box,
  label,
  editing,
  isDragging,
  isGrabbed,
  selected = false,
  saving,
  isNew = false,
  hiddenNote = null,
  currentSize,
  payload,
  orgId,
  tbaConfigured,
  canOpenTeamData = false,
  onSelect,
  suppressClickRef,
  onCardPointerDown,
  onHandlePointerDown,
  onDragPointerMove,
  onDragPointerUp,
  onDragPointerCancel,
  onHandleKeyDown,
}: DashboardGridItemProps) {
  return (
    <article
      className={`dash-grid-item${editing ? " is-editing" : ""}${isDragging ? " is-dragging" : ""}${
        isGrabbed ? " is-grabbed" : ""
      }${selected ? " is-selected" : ""}${isNew ? " is-new" : ""}${hiddenNote ? " is-hidden-on-home" : ""}`}
      data-testid="dash-grid-item"
      data-widget-id={item.i}
      data-widget-type={item.type}
      data-widget-size={currentSize}
      data-widget-x={item.x}
      data-widget-y={item.y}
      data-widget-h={item.h}
      style={
        {
          transform: `translate3d(${box.left}px, ${box.top}px, 0)`,
          width: `${box.width}px`,
          height: `${box.height}px`,
          // Natural-height rows differ from the edit grid's saved heights.
          // Let CSS place each card in reading order instead of leaving its
          // old x-coordinate as an empty column after a shorter row.
          gridColumn: `span ${item.w}`,
          // Span the saved height in rows too, so a short card (Scouting) stacks under its
          // short neighbour (Calendar) beside a tall one (To-dos) instead of leaving a hole.
          gridRow: `span ${Math.max(1, item.h)}`,
          "--dash-order": item.y * 12 + item.x,
          "--dash-min-h": `${box.height}px`,
        } as CSSProperties
      }
      onPointerDown={editing ? (event) => onCardPointerDown(event, item) : undefined}
      onPointerMove={onDragPointerMove}
      onPointerUp={onDragPointerUp}
      onPointerCancel={onDragPointerCancel}
      onLostPointerCapture={onDragPointerCancel}
    >
      {editing ? (
        <>
          <button
            type="button"
            className="dash-arrange-handle dash-drag-surface"
            data-testid="dash-drag-handle"
            aria-label={`Arrange ${label}`}
            aria-describedby="dash-arrange-hint"
            aria-haspopup="dialog"
            aria-pressed={isGrabbed}
            disabled={saving}
            onPointerDown={(event) => { event.stopPropagation(); onHandlePointerDown(event, item); }}
            onKeyDown={(event) => onHandleKeyDown(event, item)}
            onClick={(event) => {
              if (!event.detail || !suppressClickRef.current) {
                event.currentTarget.focus({ preventScroll: true });
                onSelect(item.i);
              }
            }}
          >
            <span aria-hidden="true">⠿</span> Arrange
          </button>
          {hiddenNote ? (
            <p className="dash-hidden-note" data-testid="dash-hidden-note">
              {hiddenNote}
            </p>
          ) : null}
        </>
      ) : null}
      {!editing ? <DashboardCardActions type={item.type} label={label} /> : null}
      <div className="dash-widget-hit" inert={editing}>
        <DashboardWidgetView
          type={item.type}
          size={currentSize}
          payload={payload}
          orgId={orgId}
          tbaConfigured={tbaConfigured}
          canOpenTeamData={canOpenTeamData}
        />
      </div>
    </article>
  );
});

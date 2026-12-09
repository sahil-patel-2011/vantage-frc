"use client";

import { useMemo, useState } from "react";
import { Icon } from "../../components/icon";
import { Modal } from "../../components/ui";
import { EDIT_DOCK, WIDGET_SHORTCUTS } from "../../lib/nav/phone-dock";
import {
  WIDGET_SIZE_CELLS_12, WIDGET_SIZE_KEYS, catalogEntry, inferWidgetSize,
  isAlwaysShown, type DashboardWidgetLayout, type DashboardWidgetType, type WidgetSizeKey,
} from "../../lib/dashboard/catalog";
import { groupWidgetRows, HIDDEN_ON_HOME_COPY, type HiddenOnHomeReason } from "../../lib/dashboard/edit-mode";
import type { PaletteRow } from "./dashboard-board-types";
import { WIDGET_PICKER_ICON } from "./dashboard-canvas";
import "./dashboard-customize.css";

const SIZE_NAMES = { s: "Small", m: "Medium", l: "Large", xl: "Extra large" } satisfies Record<WidgetSizeKey, string>;

/** Only the selected card has an inspector. These are native tap and keyboard alternatives to dragging. */
export function DashboardCardSheet({ item, index, count, reason, onMove, onSize, onDefaultSize, onAlways, onRemove, onClose }: {
  item: DashboardWidgetLayout;
  index: number;
  count: number;
  reason?: HiddenOnHomeReason;
  onMove: (direction: "up" | "down") => void;
  onSize: (size: WidgetSizeKey) => void;
  onDefaultSize: () => void;
  onAlways: (always: boolean) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const entry = catalogEntry(item.type);
  const always = isAlwaysShown(item);
  const size = inferWidgetSize(item);
  const [dockMessage, setDockMessage] = useState("");
  return <Modal open onClose={onClose} variant="sheet" title={`Arrange ${entry?.label ?? item.type}`} scrollBody>
    <div className="dash-card-inspector">
      <fieldset>
        <legend>Position {index + 1} of {count}</legend>
        <button type="button" disabled={index <= 0} onClick={() => onMove("up")}>Move earlier</button>
        <button type="button" disabled={index >= count - 1} onClick={() => onMove("down")}>Move later</button>
      </fieldset>
      <fieldset>
        <legend>Size</legend>
        {WIDGET_SIZE_KEYS.map(key => <button key={key} type="button" aria-pressed={key === size}
          disabled={WIDGET_SIZE_CELLS_12[key].w < (entry?.minW ?? item.minW ?? 1)}
          onClick={() => onSize(key)}>{SIZE_NAMES[key]}</button>)}
        <button type="button" disabled={!entry || (item.w === entry.defaultW && item.h === entry.defaultH)}
          onClick={onDefaultSize}>Default size</button>
      </fieldset>
      <label>
        <input type="checkbox" checked={always} onChange={event => onAlways(event.target.checked)} />
        Always show this card
      </label>
      {reason ? <small>{HIDDEN_ON_HOME_COPY[reason]}</small> : null}
      {WIDGET_SHORTCUTS.some(tile => tile.id === item.type) && <button type="button" onClick={() => {
        const accepted = !window.dispatchEvent(new CustomEvent(EDIT_DOCK, { cancelable: true, detail: { widgetType: item.type } }));
        if (accepted) onClose();
        else setDockMessage("This shortcut isn’t available in your team’s bottom bar.");
      }}>Put shortcut in bottom bar</button>}
      {dockMessage && <small role="status">{dockMessage}</small>}
      <button type="button" className="is-danger" onClick={onRemove}>Remove from board</button>
    </div>
  </Modal>;
}

export function DashboardCustomizeSheet({ paletteRows, waiting, onAdd, onClose }: {
  paletteRows: PaletteRow[];
  waiting: boolean;
  onAdd: (type: DashboardWidgetType) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => groupWidgetRows(paletteRows, query), [paletteRows, query]);
  return <Modal open onClose={onClose} variant="sheet" title="Add widgets" scrollBody>
    <section id="dash-widget-sheet" data-testid="dash-widget-sheet">
      {/* Focus the section instead of opening the software keyboard on entry. */}
      <h3 className="sr-only" tabIndex={0} data-autofocus>Widget catalogue</h3>
      <label className="dash-customize-search">
        <Icon name="search" />
        <input type="search" value={query} placeholder="Search widgets" aria-label="Search widgets"
          data-testid="dash-widget-search" onChange={event => setQuery(event.target.value)} />
      </label>
      {waiting ? <p role="status">Loading your team…</p> : null}
      {!waiting && !query && paletteRows.every(row => row.status !== "add") ? <p>Every widget you can use is already on Home.</p> : null}
      {!waiting && groups.length === 0 ? <p>No widgets match “{query.trim()}”.</p> : null}
      {(waiting ? [] : groups).map(group => <section key={group.group} className="dash-customize-group" aria-label={group.label}>
        <h3 className="dash-customize-sub">{group.label}</h3>
        <ul className="dash-customize-list">{group.rows.map(({ entry, status, reason, placedLabel }) =>
          <li key={entry.type}>
            <i className="dash-customize-icon" aria-hidden="true"><Icon name={WIDGET_PICKER_ICON[entry.type] ?? "grid"} /></i>
            <span className="dash-customize-name"><strong>{entry.label}</strong><small>{status === "locked" && reason ? reason : entry.description}</small></span>
            {status === "add" ? <button className="dash-customize-add" type="button" aria-label={`Add ${entry.label}`}
              data-testid={`dash-library-${entry.type}`} onClick={() => onAdd(entry.type)}>Add</button>
              : <span className="dash-customize-state">{status === "placed" ? placedLabel ?? "On Home" : "Locked"}</span>}
          </li>)}</ul>
      </section>)}
    </section>
  </Modal>;
}

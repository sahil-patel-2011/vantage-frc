"use client";

import type { ComponentPropsWithoutRef } from "react";
import { Button } from "../../components/ui";
import { BATTERY_LOG_KINDS } from "../../lib/battery";
import {
  EMPTY_PACK_FORM,
  logKindLabel,
  type LogForm,
  type PackForm,
  type ReadyView,
  type RunFn,
} from "./batteries-model";

function BatteryField({ label, onValue, ...input }: ComponentPropsWithoutRef<"input"> & {
  label: string; onValue: (value: string) => void;
}) {
  return (
    <label className="batt-field">
      <span>{label}</span>
      <input {...input} onChange={(event) => onValue(event.target.value)} />
    </label>
  );
}

export function BatteriesForms({
  view,
  orgId,
  busy,
  packForm,
  setPackForm,
  logForm,
  setLogForm,
  run,
}: {
  view: ReadyView;
  orgId: string;
  busy: boolean;
  packForm: PackForm;
  setPackForm: (next: PackForm) => void;
  logForm: LogForm;
  setLogForm: (next: LogForm | ((prev: LogForm) => LogForm)) => void;
  run: RunFn;
}) {
  const hasPacks = view.packs.length > 0;
  const setPack = (field: keyof PackForm) => (value: string) => setPackForm({ ...packForm, [field]: value });
  // The first pack can come from an offline snapshot. Once a reading is typed, keep it attached
  // to that pack; if a refresh removed it the crew must explicitly select another one.
  const selected = logForm.batteryId || view.packs[0]?.id;
  const batteryId = view.packs.find(pack => pack.id === selected)?.id ?? "";
  const setLog = (field: keyof LogForm) => (value: string) =>
    setLogForm(prev => ({ ...prev, batteryId: prev.batteryId || batteryId, [field]: value }));
  const addPack = (
    <form id="batt-add-pack" aria-label="Add a battery" className="batt-form app-card soft-panel"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !packForm.label.trim()) return;
        const saved = await run({ ...packForm, action: "create_pack", orgId, label: packForm.label.trim() }, "create");
        if (saved) setPackForm(EMPTY_PACK_FORM);
      }}>
      {!hasPacks ? <h2>Add a battery</h2> : null}
      <p className="app-muted batt-form-hint">
        Give the battery a label. Add starting readings only if you measured them.
      </p>
      <fieldset className="batt-form-grid" disabled={busy}>
        <BatteryField label="Label" value={packForm.label} onValue={setPack("label")} required placeholder="B-01" />
        <BatteryField label="Brand" value={packForm.brand} onValue={setPack("brand")} placeholder="MK ES17-12" />
        <BatteryField label="Capacity (Ah)" value={packForm.nominalAh} onValue={setPack("nominalAh")} type="number" min="0" step="0.1" />
        <BatteryField label="Purchase date" value={packForm.purchaseDate} onValue={setPack("purchaseDate")} type="date" />
        <BatteryField label="Assignment" value={packForm.assignment} onValue={setPack("assignment")} placeholder="Spare cart" />
        <BatteryField label="Initial resistance (mΩ)" value={packForm.initialResistanceMohm} onValue={setPack("initialResistanceMohm")} type="number" min="0" step="0.1" placeholder="Optional" />
        <BatteryField label="Initial voltage (V)" value={packForm.initialVoltage} onValue={setPack("initialVoltage")} type="number" min="0" step="0.1" placeholder="Optional" />
      </fieldset>
      <Button variant={hasPacks ? "secondary" : "primary"} type="submit" disabled={busy}>Add battery</Button>
    </form>
  );
  if (!hasPacks) return addPack;
  return (
    <section className="batt-panel batt-forms" aria-label="Battery entry">
      <form id="batt-log-form" aria-label="Log an event" className="batt-form app-card soft-panel"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy || !batteryId) return;
          const saved = await run({ ...logForm, action: "log_event", orgId, batteryId }, "log");
          if (saved) setLogForm(prev => ({ ...prev, restingVoltage: "", internalResistanceMohm: "", matchKey: "", note: "" }));
        }}>
        <h2>Log an event</h2>
        <p className="app-muted batt-form-hint">Matches and practice count as cycles. Leave readings blank if you didn’t measure them.</p>
        <fieldset className="batt-form-grid" disabled={busy}>
          <label className="batt-field">
            <span>Battery</span>
            <select value={batteryId} onChange={event => setLog("batteryId")(event.target.value)}>
              {!batteryId ? <option value="">Select a battery</option> : null}
              {view.packs.map(pack => <option key={pack.id} value={pack.id}>{pack.label}</option>)}
            </select>
          </label>
          <label className="batt-field">
            <span>Event</span>
            <select value={logForm.kind} onChange={event => setLog("kind")(event.target.value)}>
              {BATTERY_LOG_KINDS.filter(kind => kind !== "retire" && kind !== "return_to_service")
                .map(kind => <option key={kind} value={kind}>{logKindLabel(kind)}</option>)}
            </select>
          </label>
          <BatteryField label="Voltage (V)" value={logForm.restingVoltage} onValue={setLog("restingVoltage")} type="number" min="0" step="0.1" placeholder="Optional" />
          <BatteryField id="batt-log-ir" label="Resistance (mΩ)" value={logForm.internalResistanceMohm} onValue={setLog("internalResistanceMohm")} type="number" min="0" step="0.1" placeholder="Optional" />
          {logForm.kind === "match" || logForm.kind === "practice" ? (
            <BatteryField label="Match key" value={logForm.matchKey} onValue={setLog("matchKey")} placeholder="2026wimi_qm5" />
          ) : null}
          <BatteryField label="Note" value={logForm.note} onValue={setLog("note")} />
        </fieldset>
        <Button variant="primary" type="submit" disabled={busy || !batteryId}>Log event</Button>
      </form>
      <details className="batt-add-disclosure">
        <summary data-disclosure>Add a battery</summary>
        {addPack}
      </details>
    </section>
  );
}


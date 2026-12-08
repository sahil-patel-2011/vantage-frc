"use client";

import { scoutOptionLabel } from "../../lib/scouting/option-label";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  applyCounterStep,
  applyMultiCounterStep,
  accumulateTimerLaps,
  appendAutoPathStop,
  AUTO_PATH_MAX_STOPS,
  counterConfig,
  fieldPositionCellLabel,
  fieldPositionCellCount,
  fieldPositionConfig,
  formatTimerSeconds,
  isFieldPositionCellAllowed,
  multiCounterConfig,
  multiCounterTotal,
  multiCounterValueOf,
  normalizeAutoPath,
  normalizeFieldPositionCells,
  normalizeTimerLaps,
  ratingConfig,
  sliderConfig,
  snapSliderValue,
  timerAverageLapSeconds,
  timerConfig,
  toggleFieldPositionCell,
  toggleRatingValue,
  type FieldDefinition,
} from "@vantage/scouting";
import { rangeFill } from "../../lib/ui/range-fill";

/**
 * Entry renderers for the scouting input studio.
 *
 * Every control here is built for a scout whose eyes are on the match, not the
 * tablet: huge tap targets, the number that matters rendered large, and a real
 * one-level undo on the controls where a mis-tap is expensive (counters and
 * timers). Nothing here fabricates a value — an untouched field stays undefined
 * so the payload never claims an observation that was not made.
 */

type FieldProps = {
  field: FieldDefinition;
  value: unknown;
  onChange(value: unknown): void;
};

/** One-level undo: remember the value before the last tap, and nothing more. */
function useOneLevelUndo(value: unknown) {
  const [undoValue, setUndoValue] = useState<unknown>(undefined);
  const [canUndo, setCanUndo] = useState(false);
  const latest = useRef(value);
  latest.current = value;

  const remember = useCallback(() => {
    setUndoValue(latest.current);
    setCanUndo(true);
  }, []);
  const clear = useCallback(() => setCanUndo(false), []);
  return { undoValue, canUndo, remember, clear };
}

export function StudioSectionHeader({ field }: { field: FieldDefinition }) {
  // A plain heading, deliberately NOT role="separator": ARIA gives separator
  // presentational children, which would strip the Auto / Teleop / Endgame
  // heading out of the accessibility tree — the one thing it exists to announce.
  return (
    <div className="scout-studio-section">
      <h3>{field.label}</h3>
      {field.helpText ? <p className="app-muted">{field.helpText}</p> : null}
    </div>
  );
}

function StudioShell({
  label,
  hint,
  headline,
  children,
}: {
  label: string;
  hint?: string | null;
  headline?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="scout-studio-field" aria-label={label}>
      <header className="scout-studio-head">
        <span className="scout-studio-label">{label}</span>
        {headline}
      </header>
      {children}
      {hint ? <small className="app-muted">{hint}</small> : null}
    </section>
  );
}

/* ------------------------------- counter --------------------------------- */

export function CounterField({ field, value, onChange, label }: FieldProps & { label: string }) {
  const config = useMemo(() => counterConfig(field), [field]);
  const { canUndo, undoValue, remember, clear } = useOneLevelUndo(value);
  const touched = typeof value === "number" && Number.isFinite(value);
  const current = touched ? value : null;

  function step(delta: number) {
    remember();
    onChange(applyCounterStep(value, delta, config));
  }

  return (
    <StudioShell
      label={label}
      hint={field.helpText ?? (config.max != null ? `Max ${config.max}` : undefined)}
      headline={
        <output className="scout-studio-readout" aria-live="polite">
          {/* Keyed so each tap remounts the number and it bumps; the live
              region itself stays put, so screen readers still announce it. */}
          <span key={current} className="scout-readout-value">
            {current ?? "—"}
          </span>
        </output>
      }
    >
      <div className="scout-counter-pad">
        <button
          type="button"
          className="scout-tap minus"
          aria-label={`Subtract 1 from ${label}`}
          disabled={current == null || current <= config.min}
          onClick={() => step(-1)}
        >
          −1
        </button>
        {config.steps.map((amount) => (
          <button
            key={amount}
            type="button"
            className={`scout-tap plus${amount === config.steps[0] ? " primary" : ""}`}
            aria-label={`Add ${amount} to ${label}`}
            disabled={config.max !== null && current !== null && current >= config.max}
            onClick={() => step(amount)}
          >
            +{amount}
          </button>
        ))}
      </div>
      <div className="scout-studio-actions">
        <button
          type="button"
          className="text-button"
          disabled={!canUndo}
          onClick={() => {
            onChange(undoValue);
            clear();
          }}
        >
          Undo last tap
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            remember();
            onChange(touched ? undefined : config.min);
          }}
        >
          {touched ? "Clear" : `Record ${config.min}`}
        </button>
      </div>
    </StudioShell>
  );
}

/* ---------------------------- multi counter ------------------------------ */

export function MultiCounterField({ field, value, onChange, label }: FieldProps & { label: string }) {
  const config = useMemo(() => multiCounterConfig(field), [field]);
  const { canUndo, undoValue, remember, clear } = useOneLevelUndo(value);
  const counts = multiCounterValueOf(value, config);
  const bag = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const observed = (key: string) => typeof bag[key] === "number" && Number.isInteger(bag[key]);
  const recordedCount = config.counters.filter(counter => observed(counter.key)).length;
  const touched = recordedCount > 0;

  function step(counterKey: string, delta: number) {
    remember();
    onChange(applyMultiCounterStep(value, counterKey, delta, config));
  }

  if (!config.counters.length) {
    return (
      <StudioShell label={label} hint="No named counters configured on this form yet.">
        <p className="app-muted">Add counters in the form builder — nothing is recorded here.</p>
      </StudioShell>
    );
  }

  return (
    <StudioShell
      label={label}
      hint={field.helpText ?? (config.max != null ? `Max ${config.max} each` : undefined)}
      headline={
        <output className="scout-studio-readout" aria-live="polite" aria-label="Recorded total">
          <span key={touched ? multiCounterTotal(value, config) : "—"} className="scout-readout-value">
            {touched ? multiCounterTotal(value, config) : "—"}
          </span>
        </output>
      }
    >
      <ul className="scout-multi-counter">
        {config.counters.map((counter) => (
          <li key={counter.key}>
            <div className="scout-multi-counter-label">
              <strong>{counter.label}</strong>
              <output aria-live="polite" aria-label={`${counter.label} count`}>{observed(counter.key) ? counts[counter.key] : "—"}</output>
            </div>
            <div className="scout-counter-pad compact">
              <button
                type="button"
                className="scout-tap minus"
                aria-label={`Subtract 1 from ${counter.label}`}
                disabled={!observed(counter.key) || counts[counter.key]! <= config.min}
                onClick={() => step(counter.key, -1)}
              >
                −1
              </button>
              {config.steps.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  className={`scout-tap plus${amount === config.steps[0] ? " primary" : ""}`}
                  aria-label={`Add ${amount} to ${counter.label}`}
                  disabled={config.max !== null && counts[counter.key]! >= config.max}
                  onClick={() => step(counter.key, amount)}
                >
                  +{amount}
                </button>
              ))}
            </div>
            <div className="scout-counter-state">
              <small>{observed(counter.key) ? "Recorded" : "Not recorded"}</small>
              <button type="button" aria-label={`${counter.label}: ${observed(counter.key) ? "clear answer" : `record ${config.min}`}`} onClick={() => {
                remember();
                const next = value && typeof value === "object" && !Array.isArray(value) ? { ...value } as Record<string, unknown> : {};
                if (observed(counter.key)) delete next[counter.key];
                else next[counter.key] = config.min;
                onChange(Object.keys(next).length ? next : undefined);
              }}>{observed(counter.key) ? "Clear" : `Record ${config.min}`}</button>
            </div>
          </li>
        ))}
      </ul>
      <small className="app-muted">{recordedCount}/{config.counters.length} counts recorded. The total includes recorded counts only.</small>
      <div className="scout-studio-actions">
        <button
          type="button"
          className="text-button"
          disabled={!canUndo}
          onClick={() => {
            onChange(undoValue);
            clear();
          }}
        >
          Undo last tap
        </button>
        <button
          type="button"
          className="text-button"
          disabled={value == null}
          onClick={() => {
            remember();
            onChange(undefined);
          }}
        >
          Clear all counts
        </button>
      </div>
    </StudioShell>
  );
}

/* -------------------------------- timer ---------------------------------- */

export function TimerField({ field, value, onChange, label }: FieldProps & { label: string }) {
  const config = useMemo(() => timerConfig(field), [field]);
  const { canUndo, undoValue, remember, clear } = useOneLevelUndo(value);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (startedAt == null) return;
    const timer = window.setInterval(() => setTick((count) => count + 1), 100);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const running = startedAt != null;
  // `tick` only exists to re-render the running clock.
  void tick;
  const liveSeconds = running ? (Date.now() - (startedAt ?? 0)) / 1000 : 0;
  const laps = config.mode === "lap" ? normalizeTimerLaps(value) : [];
  const stored =
    config.mode === "lap"
      ? accumulateTimerLaps(laps)
      : typeof value === "number" && Number.isFinite(value)
        ? value
        : 0;
  const displayed = stored + liveSeconds;
  const average = config.mode === "lap" ? timerAverageLapSeconds(laps) : null;

  function toggle() {
    if (!running) {
      setStartedAt(Date.now());
      return;
    }
    const elapsed = (Date.now() - (startedAt ?? Date.now())) / 1000;
    setStartedAt(null);
    remember();
    if (config.mode === "lap") {
      onChange([...laps, Math.round(elapsed * 1000) / 1000]);
    } else {
      onChange(Math.round((stored + elapsed) * 1000) / 1000);
    }
  }

  return (
    <StudioShell
      label={label}
      hint={
        field.helpText ??
        (config.mode === "lap"
          ? "Each start-stop records one lap; the total and average come from the laps."
          : "Start-stop adds to a single running total.")
      }
      headline={
        <output className="scout-studio-readout" aria-live="off">
          {formatTimerSeconds(displayed)}
        </output>
      }
    >
      <button
        type="button"
        className={`scout-timer-toggle${running ? " running" : ""}`}
        aria-pressed={running}
        onClick={toggle}
      >
        {running ? "Stop" : config.mode === "lap" && laps.length ? "Start next lap" : "Start"}
      </button>
      {config.mode === "lap" && laps.length ? (
        <p className="scout-timer-laps app-muted">
          {laps.length} lap{laps.length === 1 ? "" : "s"}
          {average != null ? ` · avg ${formatTimerSeconds(average)}` : ""} ·{" "}
          {laps.map((lap) => formatTimerSeconds(lap)).join(", ")}
        </p>
      ) : null}
      <div className="scout-studio-actions">
        <button
          type="button"
          className="text-button"
          disabled={!canUndo || running}
          onClick={() => {
            onChange(undoValue);
            clear();
          }}
        >
          {config.mode === "lap" ? "Undo last lap" : "Undo last stop"}
        </button>
        <button
          type="button"
          className="text-button"
          disabled={value === undefined || running}
          onClick={() => {
            remember();
            onChange(undefined);
          }}
        >
          Reset
        </button>
      </div>
    </StudioShell>
  );
}

/* -------------------------------- rating --------------------------------- */

export function RatingField({ field, value, onChange, label }: FieldProps & { label: string }) {
  const config = useMemo(() => ratingConfig(field), [field]);
  const current = typeof value === "number" ? value : 0;
  const stars = Array.from({ length: config.max }, (_, index) => index + 1);

  return (
    <StudioShell
      label={label}
      hint={field.helpText ?? "Tap the same star again to clear the rating."}
      headline={
        <output className="scout-studio-readout small" aria-live="polite">
          {current ? `${current}/${config.max}` : "—"}
        </output>
      }
    >
      <div className="scout-rating-row" role="radiogroup" aria-label={label}>
        {stars.map((star) => (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={current === star}
            aria-label={`${star} of ${config.max}`}
            className={`scout-rating-star${star <= current ? " on" : ""}`}
            onClick={() => onChange(toggleRatingValue(value, star, config))}
          >
            {star <= current ? "★" : "☆"}
          </button>
        ))}
      </div>
    </StudioShell>
  );
}

/* ----------------------------- multi select ------------------------------ */

export function MultiSelectField({ field, value, onChange, label }: FieldProps & { label: string }) {
  const options = field.options ?? [];
  const picked = Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

  function toggle(option: string) {
    const next = picked.includes(option)
      ? picked.filter((item) => item !== option)
      : [...picked, option];
    onChange(next.length ? next : undefined);
  }

  if (!options.length) {
    return (
      <StudioShell label={label} hint="No options configured on this form yet.">
        <p className="app-muted">Add options in the form builder — nothing is recorded here.</p>
      </StudioShell>
    );
  }

  return (
    <StudioShell
      label={label}
      hint={field.helpText ?? "Pick any number — all of them are stored."}
      headline={
        <output className="scout-studio-readout small" aria-live="polite">
          {picked.length ? `${picked.length} picked` : "none"}
        </output>
      }
    >
      <div className="scout-multi-select" role="group" aria-label={label}>
        {options.map((option) => {
          const on = picked.includes(option);
          return (
            <button
              key={option}
              type="button"
              className={`scout-chip${on ? " on" : ""}`}
              aria-pressed={on}
              onClick={() => toggle(option)}
            >
              {scoutOptionLabel(option)}
            </button>
          );
        })}
      </div>
    </StudioShell>
  );
}

/* -------------------------------- slider --------------------------------- */

export function SliderField({ field, value, onChange, label }: FieldProps & { label: string }) {
  const config = useMemo(() => sliderConfig(field), [field]);
  const touched = typeof value === "number" && Number.isFinite(value);
  const current = touched ? (value as number) : config.min;

  return (
    <StudioShell
      label={label}
      hint={field.helpText}
      headline={
        <output className="scout-studio-readout small" aria-live="polite">
          {touched ? current : "—"}
        </output>
      }
    >
      <input
        className="scout-slider"
        type="range"
        min={config.min}
        max={config.max}
        step={config.step}
        value={current}
        style={rangeFill(current, config.min, config.max)}
        aria-label={label}
        aria-valuetext={touched ? String(current) : "not set"}
        onChange={(event) => onChange(snapSliderValue(event.target.valueAsNumber, config))}
      />
      <div className="scout-slider-scale app-muted">
        <span>{config.minLabel ?? config.min}</span>
        <span>{config.maxLabel ?? config.max}</span>
      </div>
      {touched ? (
        <div className="scout-studio-actions">
          <button type="button" className="text-button" onClick={() => onChange(undefined)}>
            Clear
          </button>
        </div>
      ) : (
        <small className="app-muted">Not set — drag to record a value.</small>
      )}
    </StudioShell>
  );
}

/* ----------------------------- field position ---------------------------- */

/**
 * A labeled grid over a neutral field rectangle. Deliberately NO game art and
 * no element names: the stored value is a list of cell indices, so a form
 * published this season still reads correctly after the next game reveal.
 */
export function FieldPositionField({
  field,
  value,
  onChange,
  label,
}: FieldProps & { label: string }) {
  const config = useMemo(() => fieldPositionConfig(field), [field]);
  const picked = normalizeFieldPositionCells(value, config);
  const cells = Array.from({ length: fieldPositionCellCount(config) }, (_, index) => index);

  function toggle(cell: number) {
    const next = toggleFieldPositionCell(value, cell, config);
    onChange(next.length ? next : undefined);
  }

  return (
    <StudioShell
      label={label}
      hint={
        field.helpText ??
        `Tap where it happened. ${config.gridCols} × ${config.gridRows} grid — only cell numbers are stored.`
      }
      headline={
        <output className="scout-studio-readout small" aria-live="polite">
          {picked.length
            ? picked.map((cell) => fieldPositionCellLabel(cell, config)).join(" ")
            : "none"}
        </output>
      }
    >
      {/*
        The grid scrolls sideways rather than squeezing: a 12-column grid on a
        360px phone would otherwise give ~25px cells, well under the tap target
        a scout can hit without looking down. Cells stay >=44px wide and the
        container scrolls instead.
      */}
      <div className="scout-field-grid-scroll">
        <div
          className="scout-field-grid"
          role="group"
          aria-label={`${label} field grid`}
          style={{
            gridTemplateColumns: `repeat(${config.gridCols}, minmax(44px, 1fr))`,
            gridTemplateRows: `repeat(${config.gridRows}, minmax(48px, 1fr))`,
          }}
        >
          {cells.map((cell) => {
            const allowed = isFieldPositionCellAllowed(cell, config);
            const on = picked.includes(cell);
            const cellLabel = fieldPositionCellLabel(cell, config);
            return (
              <button
                key={cell}
                type="button"
                className={`scout-field-cell${on ? " on" : ""}`}
                disabled={!allowed}
                aria-pressed={on}
                aria-label={`Cell ${cellLabel}`}
                onClick={() => toggle(cell)}
              >
                {cellLabel}
              </button>
            );
          })}
        </div>
      </div>
      {picked.length ? (
        <div className="scout-studio-actions">
          <button type="button" className="text-button" onClick={() => onChange(undefined)}>
            Clear positions
          </button>
        </div>
      ) : null}
    </StudioShell>
  );
}

/**
 * The route a robot drove in autonomous. Tap the grid in the order it went: each stop is
 * numbered on the cell, "Undo last stop" takes one back. Stored as the ordered cell numbers
 * only, like Field position. The pre-match briefing plays our alliance's routes together.
 */
export function AutoPathField({
  field,
  value,
  onChange,
  label,
}: FieldProps & { label: string }) {
  const config = useMemo(() => fieldPositionConfig(field), [field]);
  const route = normalizeAutoPath(value, config);
  const cells = Array.from({ length: fieldPositionCellCount(config) }, (_, index) => index);
  const stopsAt = (cell: number) =>
    route.map((stop, index) => (stop === cell ? index + 1 : null)).filter((n): n is number => n != null);

  return (
    <StudioShell
      label={label}
      hint={field.helpText ?? "Tap the cells in the order the robot drove. Tap Undo if you tap the wrong one."}
      headline={
        <output className="scout-studio-readout small" aria-live="polite">
          {route.length
            ? route.map((cell) => fieldPositionCellLabel(cell, config)).join(" → ")
            : "no route yet"}
        </output>
      }
    >
      {/* Which end is ours: 18 bare cells did not say where the robot starts from. */}
      <p className="scout-auto-path-ends" aria-hidden="true">
        <span>← Our driver stations (column A)</span>
        <span>Far side →</span>
      </p>
      <div className="scout-field-grid-scroll">
        <div
          className="scout-field-grid scout-auto-path"
          role="group"
          aria-label={`${label}: tap the route in order`}
          style={{
            gridTemplateColumns: `repeat(${config.gridCols}, minmax(44px, 1fr))`,
            gridTemplateRows: `repeat(${config.gridRows}, minmax(48px, 1fr))`,
          }}
        >
          {cells.map((cell) => {
            const allowed = isFieldPositionCellAllowed(cell, config);
            const stops = stopsAt(cell);
            const cellLabel = fieldPositionCellLabel(cell, config);
            const full = route.length >= AUTO_PATH_MAX_STOPS;
            return (
              <button
                key={cell}
                type="button"
                className={`scout-field-cell${stops.length ? " on" : ""}`}
                disabled={!allowed || full}
                aria-label={`Cell ${cellLabel}${stops.length ? `, stop ${stops.join(" and ")}` : ""}`}
                onClick={() => {
                  const next = appendAutoPathStop(value, cell, config);
                  onChange(next.length ? next : undefined);
                }}
              >
                {stops.length ? <b className="scout-auto-path-stop">{stops.join("·")}</b> : cellLabel}
              </button>
            );
          })}
        </div>
      </div>
      {route.length ? (
        <div className="scout-studio-actions">
          <button
            type="button"
            className="text-button"
            onClick={() => {
              const next = route.slice(0, -1);
              onChange(next.length ? next : undefined);
            }}
          >
            Undo last stop
          </button>
          <button type="button" className="text-button" onClick={() => onChange(undefined)}>
            Clear route
          </button>
        </div>
      ) : null}
    </StudioShell>
  );
}

/** True when `field` should render through a studio control. */
export function isStudioField(field: FieldDefinition): boolean {
  return (
    field.type === "counter" ||
    field.type === "multi_counter" ||
    field.type === "timer" ||
    field.type === "rating" ||
    field.type === "multi_select" ||
    field.type === "slider" ||
    field.type === "section_header" ||
    field.type === "field_position" ||
    field.type === "auto_path"
  );
}

/** Render the right studio control, or null when `field` is not a studio type. */
export function StudioField({
  field,
  value,
  onChange,
  label,
}: FieldProps & { label: string }) {
  switch (field.type) {
    case "section_header":
      return <StudioSectionHeader field={field} />;
    case "counter":
      return <CounterField field={field} value={value} onChange={onChange} label={label} />;
    case "multi_counter":
      return <MultiCounterField field={field} value={value} onChange={onChange} label={label} />;
    case "timer":
      return <TimerField field={field} value={value} onChange={onChange} label={label} />;
    case "rating":
      return <RatingField field={field} value={value} onChange={onChange} label={label} />;
    case "multi_select":
      return <MultiSelectField field={field} value={value} onChange={onChange} label={label} />;
    case "slider":
      return <SliderField field={field} value={value} onChange={onChange} label={label} />;
    case "field_position":
      return <FieldPositionField field={field} value={value} onChange={onChange} label={label} />;
    case "auto_path":
      return <AutoPathField field={field} value={value} onChange={onChange} label={label} />;
    default:
      return null;
  }
}

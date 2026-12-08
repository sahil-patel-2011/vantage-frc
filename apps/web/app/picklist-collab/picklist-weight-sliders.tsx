"use client";

import { useEffect, useMemo, useState } from "react";
import {
  PICKLIST_METRICS,
  defaultPicklistWeights,
  isFormMetricId,
  formFieldLowerIsBetter,
  picklistMetricLabel,
  type FieldStats,
  type MetricWeight,
  type PicklistMetricId,
} from "@vantage/prediction-strategy";
import { Button } from "../../components/ui";
import type { FormMetricDefinitions } from "../../lib/picklist-collab/form-metrics";
import { rangeFill } from "../../lib/ui/range-fill";

const WEIGHTS_KEY = "vantage.picklist-field-weights.v1";
const METRIC_IDS = new Set(PICKLIST_METRICS.map((metric) => metric.id));

function parseStoredWeights(raw: string | null): MetricWeight[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const byId = new Map<PicklistMetricId, number>();
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const id = (item as { id?: unknown }).id;
      const weight = (item as { weight?: unknown }).weight;
      if (typeof id !== "string" || (!METRIC_IDS.has(id as PicklistMetricId) && !isFormMetricId(id))) continue;
      if (typeof weight !== "number" || !Number.isFinite(weight)) continue;
      byId.set(id as PicklistMetricId, Math.min(2, Math.max(0, weight)));
    }
    if (byId.size === 0) return null;
    const builtin = defaultPicklistWeights().map((item) => ({
      id: item.id,
      weight: byId.get(item.id) ?? item.weight,
    }));
    // Weights for the team's own form fields ride along after the built-ins.
    const form = [...byId.entries()]
      .filter(([id]) => isFormMetricId(id))
      .map(([id, weight]) => ({ id, weight }));
    return [...builtin, ...form];
  } catch {
    return null;
  }
}

export function usePicklistFieldWeights(listId: string | null): {
  weights: MetricWeight[];
  setWeight: (id: PicklistMetricId, weight: number) => void;
  reset: () => void;
} {
  const [storedState, setStoredState] = useState<{ key: string | null; weights: MetricWeight[] }>(() => ({ key: null, weights: defaultPicklistWeights() }));
  const weights = storedState.key === listId ? storedState.weights : defaultPicklistWeights();

  useEffect(() => {
    if (!listId || typeof window === "undefined") {
      setStoredState({ key: null, weights: defaultPicklistWeights() });
      return;
    }
    let stored: MetricWeight[] | null = null;
    try { stored = parseStoredWeights(window.localStorage.getItem(`${WEIGHTS_KEY}:${listId}`)); } catch { /* Storage is optional. */ }
    setStoredState({ key: listId, weights: stored ?? defaultPicklistWeights() });
  }, [listId]);

  useEffect(() => {
    if (storedState.key !== listId || !listId || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(`${WEIGHTS_KEY}:${listId}`, JSON.stringify(storedState.weights));
    } catch {
      // Best-effort — ranking still works for this session.
    }
  }, [listId, storedState]);

  return useMemo(
    () => ({
      weights,
      setWeight: (id: PicklistMetricId, weight: number) => {
        // A form field's first move adds it; the built-ins are always present.
        setStoredState(previous => {
          const current = previous.key === listId ? previous.weights : defaultPicklistWeights();
          const safeWeight = Math.max(0, Math.min(2, Number.isFinite(weight) ? weight : 0));
          return { key: listId, weights: current.some(item => item.id === id)
            ? current.map(item => item.id === id ? { ...item, weight: safeWeight } : item) : [...current, { id, weight: safeWeight }] };
        });
      },
      reset: () => setStoredState({ key: listId, weights: defaultPicklistWeights() }),
    }),
    [weights, listId],
  );
}

export function PicklistWeightSliders({
  weights,
  fieldStats,
  formDefinitions,
  onWeight,
  onReset,
}: {
  weights: MetricWeight[];
  fieldStats: FieldStats;
  formDefinitions?: FormMetricDefinitions;
  onWeight: (id: PicklistMetricId, weight: number) => void;
  onReset: () => void;
}) {
  const weightById = new Map(weights.map((item) => [item.id, item.weight]));
  // A slider that can never move is noise. Show the ones this event has data
  // for; say in one line how many are waiting on data.
  const builtinReady = PICKLIST_METRICS.filter((metric) => (fieldStats[metric.id]?.n ?? 0) >= 2);
  const waiting = PICKLIST_METRICS.length - builtinReady.length;
  // Then every number the team's own form collects, measured at this event.
  const formReady = (Object.keys(fieldStats) as PicklistMetricId[])
    .filter((id) => isFormMetricId(id) && (fieldStats[id]?.n ?? 0) >= 2)
    .sort()
    .map((id) => ({ id, label: isFormMetricId(id) ? formDefinitions?.[id]?.label ?? picklistMetricLabel(id) : picklistMetricLabel(id), source: "form" as const }));
  // "Total points" from the public ratings and "Total points" from the team's
  // own form are different numbers; when both appear, say whose each one is.
  const labelCount = new Map<string, number>();
  for (const metric of [...builtinReady, ...formReady]) {
    const key = metric.label.toLowerCase();
    labelCount.set(key, (labelCount.get(key) ?? 0) + 1);
  }
  const ready: Array<{ id: PicklistMetricId; label: string; source: "event" | "scout" | "form" }> = [
    ...builtinReady,
    ...formReady,
  ].map((metric) => {
    if ((labelCount.get(metric.label.toLowerCase()) ?? 0) < 2) return metric;
    const owner = metric.source === "event" ? "Public rating" : "Our scouts";
    return { ...metric, label: `${owner}: ${metric.label.charAt(0).toLowerCase()}${metric.label.slice(1)}` };
  });
  return (
    <section className="app-card soft-panel picklist-weight-sliders" aria-label="How much each rating matters">
      <header>
        <h2>Compared to this event</h2>
        <p className="app-muted">
          Drag a slider to say how much that matters to your alliance — the ranking below moves as you drag.
          {waiting > 0 ? ` ${waiting} built-in metrics need observations or synced ratings for at least two teams.` : ""}
        </p>
        {ready.length ? <Button variant="ghost" size="sm" type="button" onClick={onReset}>
          Reset weights
        </Button> : null}
      </header>
      <ol className="picklist-weight-sliders-list">
        {ready.map((metric) => {
          const weight = weightById.get(metric.id) ?? 0;
          const field = fieldStats[metric.id]!;
          return (
            <li key={metric.id}>
              <label>
                <span>
                  {metric.label}
                  <small className="app-muted">
                    {metric.source === "event"
                      ? `public rating · ${field.n} teams`
                      : `our scouting · ${field.n} teams`}
                    {isFormMetricId(metric.id) && formDefinitions?.[metric.id]?.unit ? ` · ${formDefinitions[metric.id]!.unit}` : ""}
                    {isFormMetricId(metric.id) && formFieldLowerIsBetter(metric.id.slice(5)) ? " · lower is better" : ""}
                  </small>
                </span>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={weight}
                  style={rangeFill(weight, 0, 2)}
                  aria-label={`${metric.label} weight`}
                  onChange={(event) => onWeight(metric.id, Number(event.target.value))}
                />
                <b aria-hidden="true">{weight.toFixed(1)}</b>
              </label>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

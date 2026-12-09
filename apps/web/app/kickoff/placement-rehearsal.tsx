"use client";

import { useState } from "react";
import { projectPlacementRun } from "../../lib/kickoff/next-season";
import { withOrgHref } from "../../lib/nav/product-nav";

const fields = [
  ["attempts", "Placement attempts", "numeric"], ["placed", "Successful placements", "numeric"],
  ["elapsed", "Practice run (seconds)", "decimal"], ["window", "Time to model (seconds)", "decimal"],
] as const;

/** Before kickoff, the team can model a task with its own trial data, without inventing match rules. */
export function PlacementRehearsal({ seasonYear, orgId }: { seasonYear: number; orgId: string }) {
  const [values, setValues] = useState({ attempts: "", placed: "", elapsed: "", window: "" });
  const complete = fields.every(([key]) => values[key].trim() !== "");
  const forecast = complete ? projectPlacementRun(+values.attempts, +values.placed, +values.elapsed, +values.window) : null;
  return <details className="placement-rehearsal">
    <summary data-disclosure>Try a placement scenario for {seasonYear}</summary>
    <p>Time a full pickup-to-release run. Use the same height and game piece when comparing elevator travel, arm reach or gripper reliability. Count retries in the run time.</p>
    <div className="ns-form placement-trial-fields">
      {fields.map(([key, label, mode]) => <label key={key}>{label}
        <input type="number" inputMode={mode} min={key === "placed" ? 0 : key === "attempts" ? 1 : 0}
          step={mode === "numeric" ? 1 : "any"} value={values[key]}
          onChange={event => setValues({ ...values, [key]: event.target.value })} />
      </label>)}
    </div>
    <p role="status">{forecast
      ? `At this practice pace: ${forecast.expected.toFixed(1)} successful placements in ${values.window} seconds (${Math.round(forecast.successRate * 100)}% success; ${forecast.secondsPerAttempt.toFixed(1)} seconds per attempt).`
      : complete ? "Use positive times and whole attempt counts. Successful placements cannot exceed attempts."
        : "Enter your measured run and a time window to estimate throughput. This does not predict official match points."}</p>
    <a href={withOrgHref(`/competition?tab=forms&year=${seasonYear}&template=placement`, orgId)}>Prepare a {seasonYear} placement form</a>
    <p><a href={withOrgHref("/cad/setup#frcdesign", orgId)}>Set up the placement prototype in Onshape</a></p>
  </details>;
}

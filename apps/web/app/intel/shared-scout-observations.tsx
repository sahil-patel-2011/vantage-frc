"use client";

import { anySignal } from "../../lib/abort/any-signal";
import { useEffect, useState } from "react";
import type { IntelScoutNote } from "../../lib/intel/intel-related";
import { FEATURE_API_TIMEOUT_MS } from "../../lib/nav/resolve-org";
import { ScoutObservationExplorer } from "./scout-observation-explorer";

type SharedRow = IntelScoutNote & {
  kind?: "pit";
  sourceOrgId: string;
  sourceTeamNumber: number | null;
  schemaId: string;
  schemaVersion: number;
};
type SharedSubject = { orgId: string; teamKey: string; eventKey: string | null };
export function SharedScoutObservations(props: SharedSubject) {
  return <SharedSubjectView key={JSON.stringify([props.orgId, props.eventKey, props.teamKey])} {...props} />;
}
function SharedSubjectView({
  orgId,
  teamKey,
  eventKey,
}: {
  orgId: string;
  teamKey: string;
  eventKey: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<SharedRow[]>([]);
  const [status, setStatus] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!open || !eventKey) return;
    const check = () => {
      if (!document.hidden) setRefresh((n) => n + 1);
    };
    const timer = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, [open, eventKey]);
  useEffect(() => {
    if (!open || !eventKey) return;
    const controller = new AbortController();
    setStatus("Checking current sharing permissions…");
    // Shared data is deliberately not saved in Vantage's offline cache.
    void fetch("/api/scouting/shared?" + new URLSearchParams({ orgId, teamKey, eventKey }), {
      cache: "no-store",
      signal: anySignal([controller.signal, AbortSignal.timeout(FEATURE_API_TIMEOUT_MS)]),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return response.json() as Promise<{
          rows: SharedRow[];
          pitRows?: SharedRow[];
          pitTruncated?: boolean;
          truncated: boolean;
        }>;
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          const all = [...data.rows, ...(data.pitRows ?? []).map((r) => ({ ...r, kind: "pit" as const }))];
          setRows(all);
          setStatus(
            data.truncated || data.pitTruncated
              ? "Showing up to 2,000 match reports and 500 pit visits. This is a partial dataset."
              : all.length
                ? ""
                : "No other teams are sharing observations for this robot at this event.",
          );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRows([]);
          setStatus("Shared scouting is unavailable. Connect and refresh to check current permissions.");
        }
      });
    return () => controller.abort();
  }, [orgId, teamKey, eventKey, open, refresh]);
  const groups = new Map<string, SharedRow[]>();
  for (const row of rows) {
    const key = row.sourceOrgId + ":" + row.schemaId;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return (
    <details
      className="intel-shared-scouting"
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) setRows([]);
      }}
    >
      <summary data-disclosure>Shared scouting from other teams</summary>
      <p className="app-muted">
        Event: {eventKey ?? "choose an active event"}. Sources and form versions stay separate so different
        units are never mixed. Private notes and scout identities are excluded. Shared reports are available
        online; turning sharing off stops future access but cannot recall copies someone already saved.
      </p>
      {open && eventKey ? (
        <button type="button" className="text-button" onClick={() => setRefresh((value) => value + 1)}>
          Refresh shared scouting
        </button>
      ) : null}
      {status ? <p role="status">{status}</p> : null}
      {[...groups].map(([key, group]) =>
        group[0]?.kind === "pit" ? (
          <section key={key} aria-label="Shared pit observations">
            <h3>
              Shared pit visits ·{" "}
              {group[0].sourceTeamNumber ? `Team ${group[0].sourceTeamNumber}` : "Vantage team"}
            </h3>
            <p>Form v{group[0].schemaVersion}. These are pit observations, not match results.</p>
            {group.map((row, index) => (
              <details key={index}>
                <summary>
                  Visit {index + 1} · {row.confidence} confidence
                </summary>
                <dl>
                  {row.fields?.map((field) => (
                    <div key={field.key}>
                      <dt>{field.label}</dt>
                      <dd>
                        {Array.isArray(row.payload[field.key])
                          ? (row.payload[field.key] as unknown[]).join(", ")
                          : typeof row.payload[field.key] === "boolean"
                            ? row.payload[field.key]
                              ? "Yes"
                              : "No"
                            : String(row.payload[field.key] ?? "Not recorded")}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            ))}
          </section>
        ) : (
          <ScoutObservationExplorer
            key={key}
            rows={group}
            activeEventKey={eventKey}
            privateNotes={false}
            sourceLabel={
              (group[0]!.sourceTeamNumber ? "Team " + group[0]!.sourceTeamNumber : "a Vantage team") +
              (group[0]!.kind === "pit" ? " · pit form v" : " · form v") +
              group[0]!.schemaVersion
            }
          />
        ),
      )}
    </details>
  );
}

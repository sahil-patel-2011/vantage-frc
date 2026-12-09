"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../components/ui";
import { labelForMatchKey } from "../../lib/scouting/next-match";
import { SCOUT_OUTBOX_CHANGED_EVENT, type QueuedStation } from "../../lib/scout-offline";
import { conflictBeforeOpening, STATION_COVERAGE_CHANGED, stationClaimResult, validStationTarget, type StationCheck, type StationState } from "../../lib/scouting/station-coverage";
import type { AutomaticResult } from "./use-automatic-station";

type Props = {
  orgId: string; eventKey: string; teamKey: string; matchKey: string; userId?: string;
  state: StationState; online: boolean; correctionId?: string | null; askToEdit?: boolean;
  lineupMismatch?: boolean; onAutomaticResult?: (result: AutomaticResult) => void;
  onBack(): void; children: ReactNode;
};

/** Mount with a new key for each scoped robot. Nothing from this check is a saved report. */
export function StationGate({ enabled = true, ready = true, suggested = false, ...props }: Props & {
  enabled?: boolean; ready?: boolean; suggested?: boolean;
}) {
  if (!enabled) return <>{props.children}</>;
  if (!ready) return <p role="status">Checking reports saved on this device…</p>;
  if (suggested) return <p className="app-muted">Choose an open robot above, or tap a station to scout it yourself.</p>;
  return <SelectedStation key={`${props.orgId}|${props.eventKey}|${props.matchKey}|${props.teamKey}`} {...props} />;
}

function SelectedStation({ orgId, eventKey, teamKey, matchKey, userId, state, online, correctionId, askToEdit, lineupMismatch, onAutomaticResult, onBack, children }: Props) {
  const [duplicate, setDuplicate] = useState(false);
  const [acceptedEdit, setAcceptedEdit] = useState<string | null>(null);
  const [check, setCheck] = useState<StationCheck>({ status: "checking" });
  const valid = validStationTarget(eventKey, matchKey, teamKey);
  const [opened, setOpened] = useState(false);
  const confirmEdit = Boolean(correctionId && askToEdit && acceptedEdit !== correctionId && !onAutomaticResult);
  const pendingDuplicate = (state === "local" && !correctionId && !duplicate) || confirmEdit || Boolean(correctionId && onAutomaticResult);
  useEffect(() => {
    if (!valid) return;
    if (!online || pendingDuplicate) {
      setCheck(previous => previous.status === "conflict" || previous.status === "denied" ? previous : { status: "unchecked" });
      return;
    }
    let disposed = false, busy = false, queued = false;
    const leaseId = crypto.randomUUID();
    const scope = { orgId, eventKey, matchKey, teamKey, leaseId };
    let previousLeaseId: string | undefined;
    try {
      const key = `vantage-scout-lease:${userId ?? ""}:${orgId}`;
      const target = `${eventKey}|${matchKey}|${teamKey.toLowerCase()}`;
      const previous = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (previous?.target === target && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(previous.leaseId)) previousLeaseId = previous.leaseId;
      sessionStorage.setItem(key, JSON.stringify({ target, leaseId }));
    } catch { /* Without tab storage, a live claim still works; an abandoned one expires. */ }
    const request = (action: "open" | "release") => fetch("/api/scouting/stations", {
      method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
      keepalive: action === "release", signal: AbortSignal.timeout(4500),
      body: JSON.stringify({ ...scope, action, duplicate, previousLeaseId, ...(correctionId ? { clientId: correctionId } : {}) }),
    });
    // Saving is local-first. Keep the final few seconds of this lease while the outbox sends:
    // a second phone must not see an open robot between closing the form and the server commit.
    const saved = (event: Event) => {
      const row = (event as CustomEvent<{ queuedStation?: QueuedStation }>).detail?.queuedStation;
      if (row?.orgId === orgId && row.eventKey === eventKey && row.matchKey === matchKey && row.teamKey.toLowerCase() === teamKey.toLowerCase()) queued = true;
    };
    let lastEvidence = "";
    const changed = () => window.dispatchEvent(new CustomEvent(STATION_COVERAGE_CHANGED, { detail: { orgId, eventKey } }));
    const release = () => {
      if (!queued) void request("release").then(res => { if (res.ok && lastEvidence === "claimed") changed(); }).catch(() => undefined);
    };
    const refresh = async () => {
      if (document.visibilityState === "hidden" || busy || queued || navigator.onLine === false) return;
      busy = true;
      try {
        const res = await request("open");
        if (res.status === 401 || res.status === 403) {
          if (!disposed) setCheck({ status: "denied" });
          return;
        }
        if (!res.ok) throw new Error("unavailable");
        const result = stationClaimResult.parse(await res.json());
        if (result.status === "claimed") previousLeaseId = undefined;
        if (!disposed) {
          setCheck(result);
          const evidence = result.status === "conflict" ? result.reason : result.status;
          if (evidence !== lastEvidence && (result.status === "claimed" || result.status === "conflict")) changed();
          lastEvidence = evidence;
        }
        else if (result.status === "claimed") release();
      } catch {
        if (!disposed) setCheck(previous => previous.status === "conflict" || previous.status === "denied" ? previous : { status: "unchecked" });
      } finally { busy = false; }
    };
    const recheck = () => {
      if (document.visibilityState === "hidden" || navigator.onLine === false || queued) return;
      // The tab may have slept longer than the lease. Keep the existing answers mounted
      // but wait for the real station check before accepting more input or a save.
      setCheck(current => current.status === "claimed" || current.status === "unchecked" ? { status: "checking" } : current);
      void refresh();
    };
    recheck();
    const interval = window.setInterval(refresh, 25_000);
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("pageshow", recheck);
    window.addEventListener("pagehide", release);
    window.addEventListener(SCOUT_OUTBOX_CHANGED_EVENT, saved);
    return () => {
      disposed = true; window.clearInterval(interval);
      document.removeEventListener("visibilitychange", recheck); window.removeEventListener("pageshow", recheck);
      window.removeEventListener("pagehide", release); release();
      window.removeEventListener(SCOUT_OUTBOX_CHANGED_EVENT, saved);
    };
  }, [orgId, eventKey, matchKey, teamKey, userId, valid, duplicate, online, correctionId, pendingDuplicate]);
  const conflict = conflictBeforeOpening(check, state, correctionId);
  const waiting = online && check.status === "checking";
  const excluded = check.status === "not_scheduled" || (lineupMismatch && (!online || check.status === "unchecked"));
  const showForm = valid && check.status !== "denied" && !excluded && !waiting && !onAutomaticResult && !confirmEdit && (duplicate || !conflict);
  useEffect(() => {
    if (!onAutomaticResult || waiting || check.status === "denied") return;
    onAutomaticResult(excluded || conflict || correctionId ? "occupied" : online && check.status === "claimed" ? "claimed" : "unavailable");
  }, [onAutomaticResult, waiting, check.status, excluded, conflict, correctionId, online]);
  useEffect(() => { if (showForm) setOpened(true); }, [showForm]);
  const choose = <Button type="button" onClick={onBack}>Choose another robot</Button>;
  if (!valid) return <p role="alert">This robot or match doesn’t match the selected event. {choose}</p>;
  if (check.status === "denied") return <p role="alert">Your session or team access changed. Sign in again to scout. {choose}</p>;
  if (onAutomaticResult) return <p role="status">Finding an open station in {labelForMatchKey(matchKey) ?? matchKey}…</p>;
  if (excluded) return <p role="alert">Team {teamKey.slice(3)} isn’t in this qualification match’s published lineup. {choose}</p>;
  return <>
    {confirmEdit ? <section className="station-warning" aria-label="Check scouting coverage">
      <p>You already scouted team {teamKey.slice(3)} in {labelForMatchKey(matchKey) ?? matchKey}. Saving changes will replace your report.</p>
      {choose} <Button type="button" variant="secondary" onClick={() => { setCheck({ status: "checking" }); setAcceptedEdit(correctionId ?? null); }}>Edit my report</Button>
    </section> : waiting ? <p role="status">Checking coverage for {teamKey.slice(3)}…</p> : !duplicate && conflict ? (
    <section className="station-warning" aria-label="Check scouting coverage">
      <strong>{teamKey.slice(3)} · {labelForMatchKey(matchKey) ?? matchKey}</strong>
      <p>{conflict === "active" ? "Another scout is watching this robot now." : conflict === "recent" ?
        "This robot was being scouted at the last coverage check." : conflict === "local" ?
        "There is already a report for this robot saved on this device." : "Your team already has a report for this robot in this match."}
        {" "}Choose an uncovered robot, or add a second observation if you meant to compare notes.</p>
      {choose} <Button type="button" variant="secondary" onClick={() => { setCheck({ status: "checking" }); setDuplicate(true); }}>Scout anyway</Button>
    </section>
    ) : check.status === "unchecked" || !online ?
      <p className="app-muted" role="status">Live coverage isn’t available for this robot. Your answers still save on this device.</p> : null}
    {showForm || opened ? <div hidden={!showForm} style={showForm ? { display: "contents" } : undefined}>{children}</div> : null}
  </>;
}

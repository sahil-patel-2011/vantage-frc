"use client";

import { useEffect, useMemo, useState } from "react";
import { listPendingEntries, SCOUT_OUTBOX_CHANGED_EVENT } from "../../lib/scout-offline";
import { STATION_COVERAGE_CHANGED, stationCoverage, stationSnapshot, type StationSnapshot, type StationTarget } from "../../lib/scouting/station-coverage";
import { scoutedRobots, type Bootstrap, type MyEntry } from "./scouting-model";

const EMPTY: MyEntry[] = [];

export function useStationCoverage(orgId: string, data: Bootstrap | null, savedHere: readonly StationTarget[], online: boolean, enabled = true) {
  const eventKey = data?.eventKey;
  const user = data?.scoutIdentity?.userId;
  const scope = enabled && eventKey && user ? `${orgId}:${eventKey}:${user}` : "";
  const [observed, setObserved] = useState<{ scope: string; snapshot: StationSnapshot; requestedAt: number } | null>(null);
  const [local, setLocal] = useState<{ scope: string; checked: boolean; entries: MyEntry[]; targets: StationTarget[] } | null>(null);
  const [live, setLive] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!scope || !eventKey) return;
    let disposed = false, reading = false, refreshAfterRead = false, generation = 0;
    const readLocal = async () => {
      const request = ++generation;
      try {
        const rows = await listPendingEntries(orgId, user);
        const matches = rows.filter(row => row.orgId === orgId && row.eventKey === eventKey && row.type === "match" && row.matchKey);
        if (!disposed && request === generation) setLocal({ scope, checked: true,
          targets: matches.map(row => ({ matchKey: row.matchKey!, teamKey: row.teamKey })),
          // A teammate's QR handoff covers the robot but is not my report to overwrite.
          entries: matches.filter(row => row.source !== "import").map(row => ({
            id: row.clientId, clientId: row.clientId, type: row.type, schemaId: row.schemaId, matchKey: row.matchKey!,
            teamKey: row.teamKey, confidence: row.confidence, updatedAt: row.updatedAt, payload: row.payload,
          })) });
      } catch {
        if (!disposed && request === generation) setLocal(current => ({
          scope, checked: false, entries: current?.scope === scope ? current.entries : [], targets: current?.scope === scope ? current.targets : [],
        }));
      }
    };
    const refresh = async () => {
      if (document.visibilityState === "hidden") return;
      void readLocal();
      if (reading) return;
      if (!online || navigator.onLine === false) { setLive(false); return; }
      reading = true;
      const requestedAt = Date.now();
      try {
        const res = await fetch(`/api/scouting/stations?${new URLSearchParams({ orgId, eventKey })}`,
          { cache: "no-store", signal: AbortSignal.timeout(4500) });
        if (!res.ok) throw new Error("unavailable");
        const snapshot = stationSnapshot.parse(await res.json());
        if (snapshot.orgId !== orgId || snapshot.eventKey !== eventKey) throw new Error("scope");
        if (!disposed) { setObserved({ scope, snapshot, requestedAt }); setNow(Date.now()); setLive(true); }
      } catch { if (!disposed) setLive(false); }
      finally {
        reading = false;
        if (!disposed && refreshAfterRead) { refreshAfterRead = false; void refresh(); }
      }
    };
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ orgId: string; eventKey: string }>).detail;
      if (detail?.orgId !== orgId || detail.eventKey !== eventKey) return;
      if (reading) refreshAfterRead = true;
      else void refresh();
    };
    void refresh();
    const interval = window.setInterval(refresh, 25_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener(SCOUT_OUTBOX_CHANGED_EVENT, refresh);
    window.addEventListener(STATION_COVERAGE_CHANGED, changed);
    return () => {
      disposed = true; window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener(SCOUT_OUTBOX_CHANGED_EVENT, refresh);
      window.removeEventListener(STATION_COVERAGE_CHANGED, changed);
    };
  }, [scope, orgId, eventKey, user, online]);
  // Expire claims on this phone even when the next read is slow or the tab slept.
  useEffect(() => {
    if (!observed || observed.scope !== scope) return;
    const times = [45_000, ...(observed.snapshot.active ?? []).map(row => row.remainingMs)]
      .map(ms => observed.requestedAt + ms).filter(at => at > now);
    if (!times.length) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(...times) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [scope, observed, now, online]);
  const localReports = local?.scope === scope ? local.entries : EMPTY;
  const coverage = useMemo(() => stationCoverage({
    matches: data?.matches ?? [],
    scouted: scoutedRobots(data), local: [...savedHere, ...(local?.scope === scope ? local.targets : [])],
    observed: observed?.scope === scope ? observed : null, online: online && live, localChecked: local?.scope === scope && local.checked, now,
  }), [data, savedHere, local, scope, observed, online, live, now]);
  return { coverage, localReports, localReady: !scope || local?.scope === scope };
}

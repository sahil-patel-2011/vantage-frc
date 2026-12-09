"use client";

import { useEffect, useState } from "react";
import { anySignal } from "../../lib/abort/any-signal";
import { toDisplayMatchIntel, type DisplayMatchIntel } from "../../lib/display/match-intel";
import { scheduledTeamKeys } from "../../lib/scouting/scheduled-stations";
import type { tvScore } from "../../lib/strategy/match-score-feed";

export type WallForecast = NonNullable<ReturnType<typeof tvScore>>;
type BoardIntel = { intel: DisplayMatchIntel | null; forecast: WallForecast | null };
const empty: BoardIntel = { intel: null, forecast: null };

export function useMatchBoardIntel(access: { token?: string; orgId?: string }, match: {
  matchKey: string; redAlliance?: unknown; blueAlliance?: unknown;
} | null, ownKey: string | null, refreshedAt?: string) {
  const query = new URLSearchParams(access.token ? { token: access.token } : { orgId: access.orgId ?? "" });
  query.set("matchKey", match?.matchKey ?? "");
  const url = match && (access.token || access.orgId) ? `/api/display/intel?${query}` : null;
  const red = scheduledTeamKeys(match?.redAlliance).join(","), blue = scheduledTeamKeys(match?.blueAlliance).join(",");
  const matchKey = match?.matchKey;
  const identity = JSON.stringify([url, ownKey, red, blue]);
  const [result, setResult] = useState<{ identity: string; data: BoardIntel } | null>(null);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(url, { cache: "no-store", signal: anySignal([controller.signal, AbortSignal.timeout(10_000)]) });
        if (!response.ok) throw new Error("unavailable");
        const body = await response.json();
        const f = body.forecast as WallForecast | undefined;
        const forecast = f && f.matchKey === matchKey && Number.isFinite(f.red) && Number.isFinite(f.blue) &&
          Number.isFinite(f.pRed) && f.pRed >= 0 && f.pRed <= 1 ? f : null;
        const intel = body.intel?.matchKey === matchKey
          ? toDisplayMatchIntel(body.intel, ownKey, { red: red.split(","), blue: blue.split(",") }) : null;
        if (!controller.signal.aborted) setResult({ identity, data: { intel, forecast } });
      } catch { if (!controller.signal.aborted) setResult(null); }
    })();
    return () => controller.abort();
  }, [url, identity, matchKey, ownKey, red, blue, refreshedAt]);
  return result?.identity === identity ? result.data : empty;
}

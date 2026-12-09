import { z } from "zod";
import type { RobotSlot, ScheduleMatch } from "./next-match";
import { normalizeTeamKey } from "./scout-target";
import { scheduledStationKeys } from "./scheduled-stations";

export type StationTarget = { matchKey: string; teamKey: string };
export const STATION_COVERAGE_CHANGED = "vantage:scouting-station-changed";
/** The full form also supports offseason B robots and legacy manually entered playoff keys. */
export function validStationTarget(eventKey: string, matchKey: string, teamKey: string) {
  const suffix = matchKey.slice(eventKey.length);
  return Boolean(eventKey) && matchKey.startsWith(`${eventKey}_`) &&
    /^_(?:qm[1-9]\d{0,2}|(?:ef|qf|sf|f)[1-9]\d{0,2}(?:m[1-9]\d{0,2})?)$/.test(suffix) &&
    /^frc/.test(teamKey) && normalizeTeamKey(teamKey)?.toLowerCase() === teamKey.toLowerCase();
}
const target = z.object({ matchKey: z.string(), teamKey: z.string() });
export const stationSnapshot = z.object({
  orgId: z.string(), eventKey: z.string(), scouted: z.array(target),
  // Null means the presence store isn't installed, not "nobody is scouting".
  active: z.array(target.extend({ remainingMs: z.number().positive() })).nullable(),
});
export const stationClaimResult = z.discriminatedUnion("status", [
  z.object({ status: z.literal("claimed") }),
  z.object({ status: z.literal("unchecked") }),
  z.object({ status: z.literal("not_scheduled") }),
  z.object({ status: z.literal("conflict"), reason: z.enum(["reported", "active"]) }),
]);
export type StationSnapshot = z.infer<typeof stationSnapshot>;
export type StationClaimResult = z.infer<typeof stationClaimResult>;
export type StationCheck = StationClaimResult | { status: "checking" | "denied" };
export type StationState = "reported" | "active" | "recent" | "local" | "available" | "unreported" | "unknown";
export const stationLabel: Record<StationState, string> = {
  reported: "Already scouted", active: "Currently scouting", recent: "Recently seen scouting", local: "Saved on this device",
  available: "Available", unreported: "No report yet", unknown: "Coverage unknown",
};
export const occupiedStation = (state: StationState) => state === "reported" || state === "active" || state === "recent" || state === "local";
export function conflictBeforeOpening(check: StationCheck, state: StationState, correctionId?: string | null) {
  if (check.status === "conflict") return check.reason;
  if (correctionId) return null;
  if (state === "local") return state;
  return check.status !== "claimed" && occupiedStation(state) ? state : null;
}
const key = (row: StationTarget) => `${row.matchKey}|${normalizeTeamKey(row.teamKey) ?? row.teamKey}`;

export function stationCoverage(input: {
  scouted: readonly StationTarget[]; local: readonly StationTarget[];
  matches: readonly ScheduleMatch[];
  observed?: { snapshot: StationSnapshot; requestedAt: number } | null;
  now: number; online: boolean; localChecked?: boolean;
}) {
  const index = new Map<string, StationState>();
  const observed = input.observed;
  // Starting the clock at request time is conservative on a slow venue connection.
  const age = observed ? Math.max(0, input.now - observed.requestedAt) : Infinity;
  const fresh = input.online && age < 45_000;
  const presenceKnown = fresh && observed?.snapshot.active != null;
  for (const claim of observed?.snapshot.active ?? []) {
    if (age < claim.remainingMs) index.set(key(claim), fresh ? "active" : "recent");
  }
  for (const row of input.local) index.set(key(row), "local");
  for (const row of observed?.snapshot.scouted ?? input.scouted) index.set(key(row), "reported");
  const scheduled = new Set(input.matches.flatMap(match => [...scheduledStationKeys(match.redAlliance), ...scheduledStationKeys(match.blueAlliance)]
    .filter(Boolean).map(teamKey => key({ matchKey: match.matchKey, teamKey }))));
  const counts = new Map<string, number>();
  for (const [id, status] of index) {
    if (!scheduled.has(id) || (status !== "reported" && status !== "local")) continue;
    const team = id.slice(id.lastIndexOf("|") + 1);
    counts.set(team, (counts.get(team) ?? 0) + 1);
  }
  const state = (matchKey: string, teamKey: string): StationState => {
    const id = key({ matchKey, teamKey });
    return index.get(id) ?? (fresh && input.localChecked !== false && scheduled.has(id) ? presenceKnown ? "available" : "unreported" : "unknown");
  };
  return { state, fresh, presenceKnown, reportedMatches: (team: string) => counts.get(normalizeTeamKey(team) ?? team) ?? 0,
    occupied: (m: string, t: string) => occupiedStation(state(m, t)),
    occupiedTargets: [...index.keys()].map(id => { const [matchKey, teamKey] = id.split("|"); return { matchKey: matchKey!, teamKey: teamKey! }; }) };
}
export type StationCoverage = ReturnType<typeof stationCoverage>;

/** A missing report alone doesn't prove no one is currently watching. */
export function openStationChoices(robots: readonly RobotSlot[], matchKey: string, coverage: StationCoverage, ownTeamKey?: string | null) {
  const rank = (robot: RobotSlot) => robot.assignedToYou ? 0 : robot.teamKey === ownTeamKey ? 2 : 1;
  return robots.filter(robot => coverage.state(matchKey, robot.teamKey) === "available")
    .sort((a, b) => rank(a) - rank(b) || coverage.reportedMatches(a.teamKey) - coverage.reportedMatches(b.teamKey));
}
export function recommendedStation(robots: readonly RobotSlot[], matchKey: string, coverage: StationCoverage, ownTeamKey?: string | null) {
  return openStationChoices(robots, matchKey, coverage, ownTeamKey)[0] ?? null;
}

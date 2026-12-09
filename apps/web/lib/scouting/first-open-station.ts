import { matchCard, matchOpenForScouting, nextMatchIndex, type Assignment, type ScheduleMatch } from "./next-match";
import { isBackupRole } from "./assignment-accountability";
import { recommendedStation, type StationCoverage, type StationTarget } from "./station-coverage";

/** Pick from actual TBA stations, not a stale assignment or a placeholder match. `schedule` is in field order. */
export function firstOpenStation(schedule: ScheduleMatch[], assignments: Assignment[], coverage: StationCoverage,
  watched: ReadonlySet<string>, ownTeamKey: string | null, now: number): StationTarget | null {
  if (!coverage.presenceKnown) return null;
  const primary = assignments.filter(a => !isBackupRole(a.role) && !watched.has(a.matchKey) && coverage.state(a.matchKey, a.teamKey) === "available");
  // Active observers aren't finished matches. Without match status, the legacy schedule
  // infers progress from reports; don't move everyone to Qual 2 as soon as Red 1 opens.
  const completed = coverage.occupiedTargets.filter(t => coverage.state(t.matchKey, t.teamKey) !== "active");
  const base = nextMatchIndex(schedule, completed, [], now);
  if (base < 0) return null;
  let first: StationTarget | null = null, own: StationTarget | null = null;
  for (let at = base; at < schedule.length; at++) {
    const match = schedule[at]!;
    if (watched.has(match.matchKey)) continue;
    const card = matchCard(schedule, at, [], primary)!;
    const robot = recommendedStation(card.robots, match.matchKey, coverage, ownTeamKey);
    if (!robot || !matchOpenForScouting(match, schedule, now)) continue;
    const target = { matchKey: match.matchKey, teamKey: robot.teamKey };
    if (robot.assignedToYou) return target;
    if (robot.teamKey !== ownTeamKey) {
      first ??= target;
      if (!primary.length) return first;
    } else own ??= target;
  }
  return first ?? own;
}

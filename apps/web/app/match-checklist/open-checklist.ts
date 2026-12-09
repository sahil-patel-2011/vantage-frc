import { parseMatchLabel } from "../../lib/match-checklist";
import type { MatchChecklistRun, UpcomingBumperMatch } from "../../lib/match-checklist/types";

type RunIdentity = Pick<MatchChecklistRun, "allDone" | "eventKey" | "teamNumber" | "matchLabel">;

/** A qualification number identifies one match in an event. Playoff labels can repeat across sets. */
export function openChecklistFor<T extends RunIdentity>(
  runs: readonly T[], match: UpcomingBumperMatch, teamNumber: number | null,
): T | undefined {
  if (teamNumber == null || !match.matchKey || !match.eventKey) return;
  const key = match.matchKey.toLowerCase();
  return runs.find((run) => {
    if (run.allDone || run.eventKey !== match.eventKey || run.teamNumber !== teamNumber) return false;
    const parsed = parseMatchLabel(run.matchLabel);
    if (parsed?.matchKey) return parsed.matchKey === key;
    return parsed?.compLevel === "qm" && key === `${match.eventKey.toLowerCase()}_qm${parsed.matchNumber}`;
  });
}

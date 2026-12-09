import type { BuiltInsight } from "../ai-insights";
import type { LeadSummary, ScoutStats } from "./lead-summary";
import type { ScoutingTotals } from "./scouted-counts";
import type { PlacementEvidence } from "../strategy/placement-evidence";

export type QuestionCoverage = {
  schemaId: string; form: string; version: number; kind: "match" | "pit";
  key: string; label: string;
  reports: number; answered: number; subjects: number; lowConfidence: number;
  agreed: number; conflicts: number;
  measured?: { robotMatches: number; minimum: number; maximum: number; mean: number };
};

export type ScoutTargetCount = { teamKey: string; robotMatches: number; pitReports: number };
export type EventContributor = Pick<ScoutStats, "userId" | "name" | "pitReports" | "matchReports"> & { targets: ScoutTargetCount[] };
export type EventAnalytics = {
  orgId: string; eventKey: string; eventName?: string | null; canLead: boolean;
  totals: ScoutingTotals; match: LeadSummary["match"];
  pit: { visited: number; total: number; reports: number };
  contributors: EventContributor[];
  questions: QuestionCoverage[];
  placements: PlacementEvidence[];
};

/** Counts, not answer text, identifying data, or cross-team observations, leave for the model. */
export function buildScoutingAnalysis(view: EventAnalytics): BuiltInsight {
  const { eventKey, totals, pit, match, questions } = view;
  const coverage = `${totals.robots} robots in ${totals.robotMatches} distinct robot-matches (${totals.reports} match reports that could have been watched). ` +
    `${match.playedScouted}/${match.playedRobots} scheduled robots covered in played matches; ${pit.visited}/${pit.total} listed pits visited.`;
  // Keep the most frequently answered questions plus some with little coverage, always
  // with their own denominators. A form version changes what a reused field key means.
  const sample = questions.length <= 18 ? questions : [...new Set([
    ...questions.filter(q => q.measured).slice(0, 6), ...questions.slice(-6), ...questions,
  ])].slice(0, 18);
  return {
    message: `Analyze our saved scouting at ${eventKey}. Summarize coverage and the strongest and thinnest observations; recommend one thing to scout or verify next. ` +
      "Distinguish report counts from distinct robot-matches and pit robots. A scout's confidence flag is not an official check. " +
      "Use observedCountsPerRobotMatch for what was actually counted: each counted match has a scheduled robot and no disagreement among non-unsure numeric answers. Do not compare unlike questions or treat missing values as zero. " +
      "Agreement describes checked answers only; unchecked answers are unknown, not wrong. Never infer a score, placement success, game rule or win probability from coverage.",
    localText: coverage,
    sources: [
      { type: "module_data", id: `scouting:${eventKey}:coverage`, importance: 1, classification: "hard_metric",
        content: JSON.stringify({ eventKey, observableMatchReports: totals, pit, playedSlots: match.playedRobots, playedCovered: match.playedScouted, upcomingUnassigned: match.upcomingUnassigned, questionsAvailable: questions.length, questionsShown: sample.length }) },
      ...(view.placements.length ? [{ type: "module_data" as const, id: `scouting:${eventKey}:placement`, importance: 1, classification: "scout_observation" as const,
        content: JSON.stringify({ unit: "Placement practice, one agreeing paired count per robot-match; not official points.", teamsAvailable: view.placements.length, teams: view.placements.slice(0, 10) }) }] : []),
      ...sample.map(q => ({
        type: "module_data" as const, id: `scouting:${eventKey}:${q.schemaId}:${q.key}`, importance: 0.9,
        classification: "hard_metric" as const,
        content: JSON.stringify({ question: q.label.slice(0, 120), form: q.form.slice(0, 120), version: q.version, kind: q.kind,
          formReports: q.reports, answeredReports: q.answered, distinctRobotsOrRobotMatches: q.subjects,
          markedLowConfidence: q.lowConfidence, officialAgreements: q.agreed, officialConflicts: q.conflicts,
          observedCountsPerRobotMatch: q.measured }),
      })),
    ],
  };
}

import { describe, expect, it } from "vitest";
import { parseInsightRequest } from "../ai-insights";
import { buildScoutingAnalysis, type EventAnalytics, type QuestionCoverage } from "./event-analytics";

const question: QuestionCoverage = { schemaId: "match-v1", form: "Match", version: 1, kind: "match",
  key: "auto_fuel", label: "Auto fuel scored", reports: 5, answered: 4, subjects: 3, lowConfidence: 1, agreed: 0, conflicts: 0,
  measured: { robotMatches: 2, minimum: 0, maximum: 6, mean: 3 } };
const view: EventAnalytics = {
  orgId: "12345678-0000-4000-8000-000000000001", eventKey: "2026miket", canLead: true,
  totals: { robots: 2, robotMatches: 3, reports: 5 }, pit: { reports: 1, total: 40, visited: 1 },
  match: { playedMatches: 2, playedRobots: 12, playedScouted: 3, playedMissed: 9, upcomingRobots: 12, upcomingUnassigned: 6, reports: 5 },
  placements: [], questions: [question, { ...question, schemaId: "match-v2", version: 2, label: "Renamed fuel", measured: undefined }],
  contributors: [{ userId: "private-person", name: "Scout name never sent", pitReports: 1, matchReports: 2, targets: [{ teamKey: "frc123", robotMatches: 1, pitReports: 1 }] }],
};

describe("scouting analysis inputs", () => {
  it("uses the chosen event, observed values and original form versions; never appends the personnel dashboard", () => {
    const request = { orgId: view.orgId, eventKey: view.eventKey, kind: "scouting_analytics", mode: "ai" };
    expect(parseInsightRequest(request)).toMatchObject(request);
    expect(() => parseInsightRequest({ ...request, eventKey: "" })).toThrow();
    const built = buildScoutingAnalysis(view);
    expect(built.sources.filter(source => source.id.includes("auto_fuel")).map(s => JSON.parse(s.content))).toMatchObject([
      { question: "Auto fuel scored", version: 1, answeredReports: 4, observedCountsPerRobotMatch: question.measured },
      { question: "Renamed fuel", version: 2 },
    ]);
    expect(JSON.parse(built.sources.at(-1)!.content)).not.toHaveProperty("observedCountsPerRobotMatch");
    expect(built.localText).toMatch(/2 robots in 3 distinct robot-matches \(5 match reports/);
    expect(JSON.stringify(built)).not.toMatch(/private-person|Scout name never sent|frc123/);
  });
});

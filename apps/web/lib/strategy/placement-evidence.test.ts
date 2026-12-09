import { describe, expect, it } from "vitest";
import { matchSpecificPlan } from "./match-plan";
import { placementEvidenceLabel, summarizePlacementEvidence, type PlacementReport } from "./placement-evidence";

const report = (matchKey: string, made: unknown, missed: unknown, confidence = "normal"): PlacementReport =>
  ({ teamKey: "frc42", matchKey, made, missed, confidence });

describe("placement evidence in the drive-team plan", () => {
  it("counts a pair once, never pairs partial reports, and distinguishes no attempts from no measurement", () => {
    const rows = summarizePlacementEvidence([
      report("q1", 3, 1), report("q1", 3, 1), report("q1", 99, 99, "low"),
      report("q2", 0, 0), report("q3", 1, 0), report("q3", 2, null),
      report("q4", 1, undefined), report("q4", null, 2), report("q5", 0, 1, "low"),
      report("q6", "5", NaN), report("q7", -1, 1.5),
    ]);
    expect(rows).toEqual([{ teamKey: "frc42", pairedMatches: 2, made: 3, missed: 1,
      conflictingMatches: 1, incompleteMatches: 1, unsureOnlyMatches: 1 }]);
    expect(placementEvidenceLabel(rows[0]!)).toContain("3 made in 4 observed attempts (75%)");
    const input = { levers: [], partners: ["frc42"], opponents: ["frc88"], ourTeamKey: "frc55", operations: [] };
    const plan = matchSpecificPlan({ ...input, placements: rows });
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatch(/Ask 42.*3 of 4.*2 matches/);
    expect(plan[0]).not.toMatch(/win chance|points/);
    expect(matchSpecificPlan({ ...input, partners: [], placements: rows })).toEqual([]);
    expect(matchSpecificPlan({ ...input, placements: summarizePlacementEvidence([report("q2", 0, 0)]) })).toEqual([]);
    expect(matchSpecificPlan({ ...input, placements: summarizePlacementEvidence([report("q1", 0, 3)]) })[0]).toMatch(/fallback.*0 of 3/);
  });
});

import { expect, it } from "vitest";
import { eligibleCorrections, feedbackAdjustment, type FeedbackGame } from "./feedback-calibration";
import { scoreGrades, type GradedCall } from "./score-grades";
const game: FeedbackGame = {
  model: "current",
  red: 90,
  blue: 80,
  pRed: 0.85,
  actualRed: 110,
  actualBlue: 100,
  winner: "red",
};
it("keeps a candidate in shadow if only this event likes it; odds and points earn promotion independently", () => {
  const t = { model: "v1", events: 3, matches: 65, decided: 62, scoreGain: 0.1, oddsGain: -0.001 };
  expect(eligibleCorrections([t], "v1")).toEqual({ scores: true, odds: false });
  expect(eligibleCorrections([{ ...t, events: 2 }], "v1")).toEqual({ scores: false, odds: false });
  expect(eligibleCorrections([t], "other")).toEqual({ scores: false, odds: false });
});
it("keeps the original call until a correction wins on different, later matches", () => {
  const history = Array.from({ length: 36 }, () => game);
  expect(feedbackAdjustment(history.slice(0, 35), "current")).toBeNull();
  expect(feedbackAdjustment(history, "other")).toBeNull();
  expect(feedbackAdjustment(history, "current")?.bias).toBeGreaterThan(0);
  expect(
    feedbackAdjustment(
      [...history.slice(0, 24), ...history.slice(24).map((r) => ({ ...r, actualRed: 90, actualBlue: 80 }))],
      "current",
    ),
  ).toBeNull();
  const highConfidenceLosses = history.map((r) => ({ ...r, actualRed: 70, actualBlue: 115, winner: "blue" }));
  expect(feedbackAdjustment(highConfidenceLosses, "current")?.shrink).toBeGreaterThan(0);
});
it("grades exact scores separately from the winner and never counts a tie as a loss", () => {
  const row: GradedCall = {
    ...game,
    source: "team",
    matchKey: "qm1",
    actualRed: 90,
    actualBlue: 80,
    evidence: { explanation: "Same-season results", posted: 8, ai: { used: false } },
  };
  const report = scoreGrades([row, { ...row, matchKey: "qm2", actualRed: 80, winner: null }]);
  expect(report.models[0]).toMatchObject({ matches: 2, exact: 1, mae: 2.5, accuracy: 1 });
  expect(report.recent.map((r) => r.correct)).toEqual([true, null]);
  const withRange={...row,red:0,actualRed:0,actualBlue:0,winner:null,evidence:{...row.evidence,intervals:{red:[0,0] as const,blue:[5,9] as const}}};
  const mixed=scoreGrades([row,withRange,{...withRange,actualRed:-1},{...row,evidence:{...row.evidence,intervals:{red:[8,2],blue:null}}}]);
  expect(mixed.models[0]).toMatchObject({matches:3,intervals:2,coverage:.5});
  expect(report.models[0]).toMatchObject({intervals:0,coverage:null});
});

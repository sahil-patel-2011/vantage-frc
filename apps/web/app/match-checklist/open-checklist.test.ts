import { describe, expect, it } from "vitest";
import { openChecklistFor } from "./open-checklist";

const match = { matchKey: "2026test_qm12", eventKey: "2026test", label: "Qual 12", bumperColor: "red" as const };
const open = { id: "run", matchLabel: "Qualification 12", eventKey: "2026test", teamNumber: 6925, allDone: false };

describe("resuming a scheduled pit checklist", () => {
  it("finds the existing open run, including a hand-entered qualification label", () => {
    expect(openChecklistFor([{ ...open, allDone: true }, open], match, 6925)).toBe(open);
  });

  it("does not substitute another robot, event, finished run or unscoped legacy run", () => {
    expect(openChecklistFor([
      { ...open, teamNumber: 254 }, { ...open, eventKey: null }, { ...open, eventKey: "2026other" },
      { ...open, allDone: true }, { ...open, matchLabel: "Practice 12" },
    ], match, 6925)).toBeUndefined();
  });

  it("does not mistake the same playoff match number from a different set for this match", () => {
    const playoff = { ...match, matchKey: "2026test_sf2m1", label: "SF 1" };
    const exact = { ...open, matchLabel: playoff.matchKey };
    expect(openChecklistFor([{ ...open, matchLabel: "SF 1" }, { ...open, matchLabel: "2026test_sf1m1" }], playoff, 6925)).toBeUndefined();
    expect(openChecklistFor([exact], playoff, 6925)).toBe(exact);
  });
});

import { describe, expect, it } from "vitest";
import { buildTeamOperationalSignal, fieldRolesFromSchemaDefinitions, rateTeam, type ScoutEntryRecord } from "../src";

const row = (id: string, matchKey: string, payload: ScoutEntryRecord["payload"], extra: Partial<ScoutEntryRecord> = {}): ScoutEntryRecord =>
  ({ id, teamKey: "frc42", matchKey, payload, confidence: "high", entryType: "match", ...extra });

describe("versioned scout inputs to strategy", () => {
  it("uses each report's own mapping, including an explicit opt-out, while retaining historical and shooter keys", () => {
    const mapped = (role: string) => fieldRolesFromSchemaDefinitions([{ fields: [{ key: "pieces", config: { role } }] }]);
    const built = buildTeamOperationalSignal("frc42", [
      row("v1", "qm1", { pieces: 2, teleop_fuel: 4 }, { fieldRoles: { ...mapped("teleop_score"), teleop_fuel: "teleop_score" } }),
      row("v2", "qm2", { pieces: 3 }, { fieldRoles: mapped("auto_score") }),
      row("v3", "qm3", { pieces: 99, autoScore: 99 }, { fieldRoles: { ...mapped("none"), autoScore: "none" } }),
      row("legacy", "qm4", { autoPoints: 9 }),
    ]);
    expect(built?.teleopCapability).toBeCloseTo(6 / 12);
    expect(built?.autoCapability).toBeCloseTo((3 + 9) / 2 / 12);
    expect(built?.scoutSample).toBe(3);
    expect(built?.provenance.map(ref => ref.entryId)).not.toContain("v3");
    const fuel = buildTeamOperationalSignal("frc42", [row("offline", "qm5", { auto_fuel: 3, teleop_fuel: 9, fuel_passed: 50 })]);
    expect(fuel?.autoCapability).toBeCloseTo(0.25);
    expect(fuel?.teleopCapability).toBeCloseTo(0.75);
  });

  it("requires measured outcomes, not pit claims, repeated submissions, or a negative defense answer", () => {
    const reports = [
      row("one", "qm1", { disabled: true, fouls: 2 }),
      row("copy", "qm1", { disabled: true, fouls: 2 }),
      row("two", "qm2", { disabled: false, fouls: 0 }),
      row("unknown", "qm3", { disabled: "could_not_see", defense_effectiveness: "did_not_defend" }),
      row("practice", "qm4", { placements_made: 4, placements_missed: 1, notes: "Opponent defended them" }),
      row("pit", "", { autoScore: 10, disabled: true, defense: true, notes: "Elevator demo" }, { entryType: "pit" }),
      row("unsure", "qm5", { fouls: 4, disabled: true }, { confidence: "low" }),
    ];
    const built = buildTeamOperationalSignal("frc42", reports);
    expect(built?.pitNotes).toEqual(["Elevator demo"]);
    expect(built?.scoutSample).toBe(2);
    expect(built?.reliability).toBe(50);
    expect(built?.autoCapability).toBeUndefined();
    expect(built?.foulRate).toBeUndefined();
    expect(built?.defenseLikely).toBeUndefined();
    const measured = buildTeamOperationalSignal("frc42", [...reports, row("three", "qm3", { fouls: 1, defense_effectiveness: "mixed" })]);
    expect(measured?.defenseLikely).toBe(true);
    expect(measured?.foulRate).toBe(1);
  });

  it("does not invent a reliability penalty for scouts who recorded something else", () => {
    const scored = row("scored", "qm1", { totalPoints: 6 });
    const practice = row("practice", "qm2", { placements_made: 4, placements_missed: 2 });
    const season = [{ teamKey: "frc42", year: 2026, epa: 32, matches: 12 }];
    const rate = (entries: ScoutEntryRecord[]) => rateTeam("frc42", 2026, season, buildTeamOperationalSignal("frc42", entries) ?? undefined);
    expect(rate([scored])).toMatchObject({ reliability: null, rating: 32 });
    expect(rate([scored, practice])).toEqual(rate([scored]));
    expect(rate([practice])).toEqual(rate([]));
  });
});

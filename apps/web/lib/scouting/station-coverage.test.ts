import { describe, expect, it } from "vitest";
import { matchCard } from "./next-match";
import { firstOpenStation } from "./first-open-station";
import { conflictBeforeOpening, recommendedStation, stationCoverage, stationSnapshot, validStationTarget } from "./station-coverage";

const matchKey = "2026test_qm1";
const row = (teamKey: string, match = matchKey) => ({ matchKey: match, teamKey });
const match = { matchKey, matchNumber: 1, redAlliance: { teamKeys: ["frc1", "", "frc3"] }, blueAlliance: { teamKeys: ["frc4", "frc5", "frc6"] } };
const snapshot = { orgId: "org", eventKey: "2026test", scouted: [row("frc1")], active: [{ ...row("frc4"), remainingMs: 2000 }] };
const model = (age: number, online = true) => stationCoverage({ matches: [match, { ...match, matchKey: "2026test_qm2" }],
  scouted: [], local: [row("frc6")], online, now: 100 + age, observed: { requestedAt: 100, snapshot } });

describe("station selection", () => {
  it("uses reports, real leases, and the personal outbox as distinct evidence for exactly one match/robot", () => {
    const coverage = model(0);
    expect(["frc1", "frc3", "frc4", "frc6"].map(t => coverage.state(matchKey, t))).toEqual(["reported", "available", "active", "local"]);
    expect(coverage.state("2026test_qm2", "frc1")).toBe("available");
    expect(coverage.state("2026test_qm2", "frc9000")).toBe("unknown");
    expect(coverage.occupied(matchKey, "frc6")).toBe(true);
    expect(coverage.occupied("2026test_qm2", "frc6")).toBe(false);
  });
  it("expires presence and stops claiming to know availability after disconnection or a stale read", () => {
    expect(model(1999).state(matchKey, "frc4")).toBe("active");
    expect(model(2000).state(matchKey, "frc4")).toBe("available");
    expect(model(45_000).state(matchKey, "frc4")).toBe("unknown");
    expect(model(1, false).state(matchKey, "frc4")).toBe("recent");
    expect(model(2000, false).state(matchKey, "frc4")).toBe("unknown");
    expect(model(1, false).state(matchKey, "frc1")).toBe("reported");
    expect(stationSnapshot.safeParse({ ...snapshot, active: undefined }).success).toBe(false);
    const noStore = stationCoverage({ matches: [match], now: 100, online: true, local: [], scouted: [], observed: { requestedAt: 100, snapshot: { ...snapshot, active: null } } });
    expect(noStore.state(matchKey, "frc5")).toBe("unreported");
    expect(recommendedStation(matchCard([match], 0, [], [])!.robots, matchKey, noStore)).toBeNull();
    expect(noStore.state(matchKey, "frc1")).toBe("reported");
  });
  it("uses distinct saved robot-matches to fill the least-covered station, behind explicit assignments", () => {
    const second = { ...match, matchNumber: 2, matchKey: "2026test_qm2" };
    const coverage = model(0);
    expect(coverage.reportedMatches("frc1")).toBe(1);
    expect(coverage.reportedMatches("frc4")).toBe(0); // a live lease is not a report
    const card = matchCard([second], 0, [], [])!;
    expect(recommendedStation(card.robots, second.matchKey, coverage)?.teamKey).toBe("frc3");
    const assigned = matchCard([second], 0, [], [row("frc1",second.matchKey)])!;
    expect(recommendedStation(assigned.robots, second.matchKey, coverage)?.teamKey).toBe("frc1");
  });
  it("keeps unassigned scouts in the current untimed match while other scouts are watching it", () => {
    const matches = [match, { ...match, matchNumber: 2, matchKey: "2026test_qm2" }];
    const coverage = stationCoverage({ matches, now: 100, online: true, local: [], scouted: [], observed: {
      requestedAt: 100, snapshot: { ...snapshot, scouted: [], active: [{ ...row("frc1"), remainingMs: 2000 }] },
    } });
    expect(firstOpenStation(matches, [], coverage, new Set(), "frc3", 100)).toEqual(row("frc4"));
    // Neither an assignment to an unpublished robot nor a backup job outranks the open Red 3.
    expect(firstOpenStation(matches, [row("frc9999"), { ...row("frc5"), role: "backup" }], coverage, new Set(), null, 100)).toEqual(row("frc3"));
    expect(firstOpenStation(matches, [row("frc5", matches[1]!.matchKey)], coverage, new Set(), null, 100)).toEqual(row("frc5", matches[1]!.matchKey));
  });
  it("does not recommend a robot when the personal outbox could not be checked", () => {
    const coverage = stationCoverage({ matches: [match], now: 100, online: true, local: [], scouted: [], localChecked: false, observed: { requestedAt: 100, snapshot } });
    expect(coverage.state(matchKey, "frc1")).toBe("reported");
    expect(recommendedStation(matchCard([match], 0, [], [])!.robots, matchKey, coverage)).toBeNull();
  });
  it("prefers an uncovered assigned robot, then another team, without inventing a missing station", () => {
    const card = matchCard([match], 0, [], [row("frc4"), row("frc5")])!;
    expect(card.robots.map(r => [r.teamNumber, r.station])).toEqual([["1", 1], ["3", 3], ["4", 1], ["5", 2], ["6", 3]]);
    expect(recommendedStation(card.robots, matchKey, model(0), "frc3")?.teamKey).toBe("frc5");
    expect(recommendedStation(card.robots, matchKey, model(100, false))).toBeNull();
  });
  it("uses positive evidence on old partial snapshots, never absence as proof", () => {
    const coverage = stationCoverage({ matches: [match], now: 0, online: true, scouted: [row("frc5B")], local: [], observed: null });
    expect(coverage.state(matchKey, "frc5b")).toBe("reported");
    expect(coverage.state(matchKey, "frc3")).toBe("unknown");
  });
  it("allows explicit duplicates and distinguishes reopening an existing ID from a new local report", () => {
    expect(conflictBeforeOpening({ status: "unchecked" }, "reported")).toBe("reported");
    expect(conflictBeforeOpening({ status: "unchecked" }, "local", "same-report")).toBeNull();
    expect(conflictBeforeOpening({ status: "claimed" }, "local")).toBe("local");
    expect(conflictBeforeOpening({ status: "conflict", reason: "active" }, "available")).toBe("active");
    expect(conflictBeforeOpening({ status: "claimed" }, "active")).toBeNull();
  });
  it("accepts supported custom/legacy playoff and offseason keys but refuses cross-event or invalid targets", () => {
    expect(validStationTarget("2026custom-e", "2026custom-e_sf2", "frc254B")).toBe(true);
    expect(validStationTarget("2026test", "2026test_sf2m1", "frc254b")).toBe(true);
    expect(validStationTarget("2026other", matchKey, "frc4")).toBe(false);
    expect(validStationTarget("2026test", matchKey, "frc0")).toBe(false);
    expect(validStationTarget("2026test", "2026test_qm0", "frc1")).toBe(false);
  });
});

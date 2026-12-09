import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { CACHED_MATCH_LINEUP_SQL } from "../apps/web/lib/scouting/cached-match-lineup-sql";
import { matchCard } from "../apps/web/lib/scouting/next-match";
import { excludedByLineup, scheduledStationKeys, scheduledTeamKeys } from "../apps/web/lib/scouting/scheduled-stations";
import { loadPlacementEvidence } from "../apps/web/lib/strategy/placement-evidence-load";

const slots = ["frc1", null, "frc3B", "frc999"];
const other = ["frc4", "frc5", "frc6"];
const shapes = [
  { red: { teamKeys: slots }, blue: { teamKeys: other } },
  { red: { team_keys: slots }, blue: other },
  { red: slots, blue: { team_keys: other } },
  { red: { teamKeys: {}, team_keys: slots }, blue: { teamKeys: other } },
];

describe("cached TBA lineup compatibility", () => {
  it.each(shapes)("keeps Red 3 in its station but counts only actual robots", ({ red, blue }) => {
    expect(scheduledStationKeys(red)).toEqual(["frc1", "", "frc3B"]);
    expect(scheduledTeamKeys(red)).toEqual(["frc1", "frc3B"]);
    expect(scheduledTeamKeys(blue)).toEqual(other);
    const saved = JSON.stringify([{ matchKey: "event_qm1", matchNumber: 1, redAlliance: red, blueAlliance: blue }]);
    const card = matchCard(JSON.parse(saved), 0, [], []);
    expect(card?.robots.filter(slot => slot.alliance === "red").map(slot => [slot.teamKey, slot.station])).toEqual([["frc1", 1], ["frc3B", 3]]);
  });

  it("uses the lineup predicate for placement reads and returns the selected robot's key", async () => {
    const client = { async query(sql: string, params: unknown[]) {
      expect(sql).toContain(CACHED_MATCH_LINEUP_SQL);
      expect(sql).toContain("lower(e.team_key)=ANY(lineup.red || lineup.blue)");
      expect(params).toEqual(["org", "event", ["frc3b"], "event_qm2"]);
      return { rows: [{ teamKey: "frc3b", matchKey: "event_qm1", confidence: "normal", made: 2, missed: 1 }] };
    } };
    const evidence = await loadPlacementEvidence(client as never, { orgId: "org", eventKey: "event", teamKeys: ["frc3B"], excludeMatch: "event_qm2" });
    expect(evidence).toMatchObject([{ teamKey: "frc3B", pairedMatches: 1, made: 2, missed: 1 }]);
  });

  it("does not resurrect a stale alias or treat a backup as a field robot", () => {
    expect(scheduledTeamKeys({ teamKeys: [], team_keys: ["frc99"] })).toEqual([]);
    expect(scheduledTeamKeys({ team_keys: { frc99: true } })).toEqual([]);
    const match = { matchKey: "event_qm1", redAlliance: { team_keys: ["frc1", "frc2", "frc3B", "frc99"] }, blueAlliance: other };
    expect(excludedByLineup(match, "frc3b")).toBe(false);
    expect(excludedByLineup(match, "frc99")).toBe(true);
    expect(excludedByLineup({ ...match, redAlliance: slots }, "frc99")).toBe(false); // incomplete qual
  });

  // Uses only bound JSON fixtures; no tables, migrations or writes. Skipped in credential-free runs.
  it.skipIf(!process.env.TEST_DATABASE_ADMIN_URL)("projects the same membership in PostgreSQL for analytics and strategy", async () => {
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_ADMIN_URL, max: 1 });
    try {
      for (const { red, blue } of [...shapes, { red: { teamKeys: [], team_keys: ["frc999"] }, blue: null },
        { red: { team_keys: { frc1: true } }, blue: ["?", 7, null] }]) {
        const { rows } = await pool.query(
          `SELECT lineup.red, lineup.blue, lower($3::text)=ANY(lineup.red) AS red_third,
                  lower($4::text)=ANY(lineup.red || lineup.blue) AS wrong_robot
             FROM (VALUES ($1::jsonb, $2::jsonb)) AS m(red_alliance, blue_alliance)
             ${CACHED_MATCH_LINEUP_SQL}`,
          [JSON.stringify(red), JSON.stringify(blue), "frc3B", "frc999"],
        );
        const expected = scheduledTeamKeys(red).map(key => key.toLowerCase());
        expect(rows).toEqual([{ red: expected, blue: scheduledTeamKeys(blue).map(key => key.toLowerCase()),
          red_third: expected.includes("frc3b"), wrong_robot: false }]);
      }
    } finally { await pool.end(); }
  });
});

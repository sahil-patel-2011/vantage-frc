import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, it } from "vitest";

// Only an explicitly supplied disposable test environment. The default suite opens no connection.
const url = process.env.TEST_SCORE_HISTORY_DATABASE_URL;
it.skipIf(!url)(
  "grades pre-start calls, ignores a replacement lineup and follows an official correction",
  async () => {
    const pool = new pg.Pool({ connectionString: url, max: 1 }),
      c = await pool.connect();
    const event = `2099grade${randomUUID().replaceAll("-", "").slice(0, 8)}`,
      match = `${event}_qm2`;
    const red = ["frc1", "frc2", "frc3"],
      blue = ["frc4", "frc5", "frc6"];
    try {
      await c.query("BEGIN");
      await c.query("INSERT INTO events_ref(event_key,year,name) VALUES($1,2099,'Test')", [event]);
      await c.query(
        "INSERT INTO matches_ref(match_key,event_key,comp_level,set_number,match_number,red_alliance,blue_alliance) VALUES($1,$2,'qm',1,2,$3,$4)",
        [
          match,
          event,
          JSON.stringify({ teamKeys: red, score: -1 }),
          JSON.stringify({ teamKeys: blue, score: -1 }),
        ],
      );
      await c.query("SET LOCAL ROLE vantage_worker");
      for (const [model, teams, signature] of [
        ["forecast", red, "A"],
        ["forecast", red, "A"],
        ["forecast", red, "B"],
        ["forecast", red, "A"],
        ["changed", ["frc20", "frc2", "frc3"], "A"],
      ] as const) {
        await c.query(
          `INSERT INTO reference_score_calls(match_key,model,red,blue,p_red,evidence,signature,called_at)
        VALUES($1,$2,35,30,0.65,$3,$4,clock_timestamp())`,
          [match, model, JSON.stringify({ redTeams: teams, blueTeams: blue }), signature],
        );
      }
      expect(
        (
          await c.query(
            "SELECT signature FROM reference_score_calls WHERE match_key=$1 AND model='forecast' ORDER BY called_at,id",
            [match],
          )
        ).rows.map((r) => r.signature),
      ).toEqual(["A", "B", "A"]);
      await c.query("RESET ROLE");
      const finish = (score: number, winner: string) =>
        c.query(
          "UPDATE matches_ref SET actual_time=coalesce(actual_time,clock_timestamp()),winning_alliance=$2,red_alliance=$3,blue_alliance=$4 WHERE match_key=$1",
          [
            match,
            winner,
            JSON.stringify({ teamKeys: red, score }),
            JSON.stringify({ teamKeys: blue, score: 30 }),
          ],
        );
      const grades = () =>
        c.query(
          "SELECT model,red,actual_red,exact_score,winner_correct FROM graded_reference_score_calls WHERE match_key=$1",
          [match],
        );
      await finish(35, "red");
      const late = await c.query(
        "INSERT INTO reference_score_calls(match_key,model,red,blue,p_red,evidence,signature) VALUES($1,'late',35,30,0.65,'{}','late') RETURNING id",
        [match],
      );
      expect(late.rowCount).toBe(0);
      expect((await grades()).rows).toEqual([
        { model: "forecast", red: 35, actual_red: 35, exact_score: true, winner_correct: true },
      ]);
      await finish(29, "blue");
      expect((await grades()).rows).toEqual([
        { model: "forecast", red: 35, actual_red: 29, exact_score: false, winner_correct: false },
      ]);
    } finally {
      await c.query("ROLLBACK");
      c.release();
      await pool.end();
    }
  },
);

it.skipIf(!url)("serializes capture against a concurrently arriving official result", async () => {
  const pool = new pg.Pool({ connectionString: url, max: 2 }),
    capture = await pool.connect(),
    ingest = await pool.connect();
  const event = `2099race${randomUUID().replaceAll("-", "").slice(0, 8)}`,
    match = event + "_qm1";
  const red = ["frc1", "frc2", "frc3"],
    blue = ["frc4", "frc5", "frc6"];
  try {
    await ingest.query(
      "INSERT INTO events_ref(event_key,year,name) VALUES($1,2099,'Concurrent grade fixture')",
      [event],
    );
    await ingest.query(
      "INSERT INTO matches_ref(match_key,event_key,comp_level,set_number,match_number,red_alliance,blue_alliance) VALUES($1,$2,'qm',1,1,$3,$4)",
      [
        match,
        event,
        JSON.stringify({ teamKeys: red, score: -1 }),
        JSON.stringify({ teamKeys: blue, score: -1 }),
      ],
    );
    await capture.query("BEGIN");
    await capture.query(
      "INSERT INTO reference_score_calls(match_key,model,red,blue,p_red,evidence,signature) VALUES($1,'race',35,30,0.65,$2,'A')",
      [match, JSON.stringify({ redTeams: red, blueTeams: blue })],
    );
    // The competing update has to wait for the capture, not silently grade zero rows.
    await ingest.query("SET lock_timeout='150ms'");
    const result = () =>
      ingest.query(
        "UPDATE matches_ref SET actual_time=clock_timestamp(),winning_alliance='red',red_alliance=$2,blue_alliance=$3 WHERE match_key=$1",
        [match, JSON.stringify({ teamKeys: red, score: 35 }), JSON.stringify({ teamKeys: blue, score: 30 })],
      );
    await expect(result()).rejects.toMatchObject({ code: "55P03" });
    await capture.query("COMMIT");
    await result();
    expect(
      (await ingest.query("SELECT exact_score FROM graded_reference_score_calls WHERE match_key=$1", [match]))
        .rows,
    ).toEqual([{ exact_score: true }]);
  } finally {
    await capture.query("ROLLBACK");
    await ingest.query("DELETE FROM matches_ref WHERE match_key=$1", [match]);
    await ingest.query("DELETE FROM events_ref WHERE event_key=$1", [event]);
    capture.release();
    ingest.release();
    await pool.end();
  }
});

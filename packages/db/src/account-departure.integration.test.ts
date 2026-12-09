import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, it } from "vitest";

// Opt in only on a disposable migrated staging database. No connection or fixture in the default suite.
const url = process.env.TEST_ACCOUNT_DEPARTURE_DATABASE_URL;
it.skipIf(!url)(
  "serializes concurrent co-owner account deletions and retains the last owner",
  async () => {
    const pool = new pg.Pool({ connectionString: url, max: 3 });
    const control = await pool.connect(),
      org = randomUUID(),
      owners = [randomUUID(), randomUUID()];
    const a = await pool.connect(),
      b = await pool.connect();
    let completion: Promise<PromiseSettledResult<void>[]> | undefined;
    try {
      await control.query("BEGIN");
      for (const id of owners) {
        await control.query(
          "INSERT INTO users(id,email,name,email_verified) VALUES($1,$2,'Lifecycle fixture',true)",
          [id, `${id}@example.test`],
        );
        await control.query("INSERT INTO profiles(user_id,date_of_birth) VALUES($1,'2000-01-01')", [id]);
      }
      await control.query(
        "INSERT INTO organizations(id,name,slug) VALUES($1::uuid,'Lifecycle concurrency fixture',$1::text)",
        [org],
      );
      await control.query(
        "INSERT INTO memberships(org_id,user_id,role) VALUES($1,$2,'owner'),($1,$3,'owner')",
        [org, ...owners],
      );
      await control.query("COMMIT");
      await control.query("BEGIN");
      await control.query("SELECT id FROM organizations WHERE id=$1 FOR UPDATE", [org]);
      const pids = await Promise.all(
        [a, b].map(async (c) => (await c.query("SELECT pg_backend_pid() AS pid")).rows[0].pid),
      );
      completion = Promise.allSettled(
        [a, b].map(async (c, i) => {
          await c.query("BEGIN");
          try {
            await c.query("SET LOCAL statement_timeout='15s'");
            await c.query("SET LOCAL ROLE vantage_app");
            await c.query("SELECT set_config('app.user_id',$1,true)", [owners[i]]);
            await c.query("SELECT delete_my_account($1)", [`${owners[i]}@example.test`]);
            await c.query("COMMIT");
          } catch (error) {
            await c.query("ROLLBACK");
            throw error;
          }
        }),
      );
      await expect
        .poll(
          async () =>
            Number(
              (
                await control.query(
                  "SELECT count(*) AS n FROM unnest($1::int[]) AS p(pid) WHERE cardinality(pg_blocking_pids(p.pid))>0",
                  [pids],
                )
              ).rows[0].n,
            ),
          { timeout: 8_000 },
        )
        .toBe(2);
      await control.query("COMMIT");
      const results = await completion;
      expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
      expect(results.find((x) => x.status === "rejected")).toMatchObject({
        reason: { detail: "vantage:last_owner" },
      });
      expect(
        (await control.query("SELECT user_id FROM memberships WHERE org_id=$1 AND role='owner'", [org]))
          .rowCount,
      ).toBe(1);
    } finally {
      await control.query("ROLLBACK");
      if (completion) await completion;
      try {
        await control.query("DELETE FROM organizations WHERE id=$1", [org]);
        await control.query("DELETE FROM notifications WHERE user_id=ANY($1::uuid[])", [owners]);
        await control.query("DELETE FROM users WHERE id=ANY($1::uuid[])", [owners]);
      } finally {
        a.release();
        b.release();
        control.release();
        await pool.end();
      }
    }
  },
  30_000,
);

it.skipIf(!url)(
  "requires the slot and selected alumni profile to belong to the same team, even when both teams are visible",
  async () => {
    const pool = new pg.Pool({ connectionString: url, max: 1 }),
      client = await pool.connect();
    const person = randomUUID(),
      a = randomUUID(),
      b = randomUUID(),
      profile = randomUUID();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO users(id,email,name,email_verified) VALUES($1,$2,'Fixture owner',true)",
        [person, `${person}@example.test`],
      );
      await client.query("INSERT INTO profiles(user_id,date_of_birth) VALUES($1,'2000-01-01')", [person]);
      for (const id of [a, b]) {
        await client.query("INSERT INTO organizations(id,name,slug) VALUES($1::uuid,'Fixture',$1::text)", [
          id,
        ]);
        await client.query("INSERT INTO memberships(org_id,user_id,role) VALUES($1,$2,'owner')", [
          id,
          person,
        ]);
      }
      await client.query("SET LOCAL ROLE vantage_app");
      await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.org_id',$2,true)", [
        person,
        a,
      ]);
      await client.query(
        "INSERT INTO alumni_network_profiles(id,org_id,full_name,added_by) VALUES($1,$2,'Fixture mentor',$3)",
        [profile, a, person],
      );
      const add = (id: string) =>
        client.query(
          "INSERT INTO alumni_network_mentor_slots(org_id,profile_id,topic,available_from,created_by) VALUES($1,$2,'Mentorship',current_date,$3)",
          [id, profile, person],
        );
      await expect(add(a)).resolves.toMatchObject({ rowCount: 1 });
      await client.query("SAVEPOINT check_scope");
      await expect(add(b)).rejects.toMatchObject({ code: "23503", constraint: "alumni_slot_team_profile" });
      await client.query("ROLLBACK TO check_scope");
    } finally {
      await client.query("ROLLBACK");
      client.release();
      await pool.end();
    }
  },
);

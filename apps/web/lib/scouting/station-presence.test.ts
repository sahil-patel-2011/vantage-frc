import type { PoolClient } from "@neondatabase/serverless";
import { describe, expect, it } from "vitest";
import { openStation, releaseStation } from "./station-presence";

const lease = { orgId: "team", eventKey: "2027test", matchKey: "2027test_qm1", teamKey: "frc3B", leaseId: "current", duplicate: false };
function fixture(options: { busy?: boolean; reported?: boolean; editing?: boolean; installed?: boolean } = {}) {
  const calls: { sql: string; args: unknown[] }[] = [];
  const client = { async query(sql: string, args: unknown[] = []) {
    calls.push({ sql, args });
    if (sql.includes("AS reported")) return { rows: [{ reported: options.reported ?? false, editing: options.editing ?? false }] };
    if (sql.includes("FROM matches_ref")) return { rows: [{ compLevel: "qm", redAlliance: { team_keys: ["frc1", "frc2", "frc3b"] }, blueAlliance: ["frc4", "frc5", "frc6"] }] };
    if (sql.includes("to_regclass")) return { rows: [{ installed: options.installed ?? true }] };
    if (sql.includes("AS busy")) return { rows: [{ busy: options.busy ?? false }] };
    return { rows: [], rowCount: 1 };
  } } as unknown as PoolClient;
  return { client, calls };
}
describe("station claim decisions", () => {
  it("rechecks occupancy after the per-robot lock; a lost race does not write", async () => {
    const { client, calls } = fixture({ busy: true });
    expect(await openStation(client, lease)).toEqual({ status: "conflict", reason: "active" });
    expect(calls[0]?.sql).toContain("pg_advisory_xact_lock");
    expect(calls.some(c => c.sql.includes("INSERT INTO"))).toBe(false);
  });
  it("requires a deliberate override for a teammate's report, but exact author corrections remain possible", async () => {
    const { client } = fixture({ reported: true });
    expect(await openStation(client, lease)).toEqual({ status: "conflict", reason: "reported" });
    expect(await openStation(client, { ...lease, duplicate: true })).toEqual({ status: "claimed" });
    expect(await openStation(fixture({ reported: true, editing: true }).client, { ...lease, clientId: "my-report" })).toEqual({ status: "claimed" });
  });
  it("never promises a claim when live presence is unavailable or the robot isn't in a complete qual", async () => {
    expect(await openStation(fixture({ installed: false }).client, lease)).toEqual({ status: "unchecked" });
    expect(await openStation(fixture().client, { ...lease, teamKey: "frc9", duplicate: true })).toEqual({ status: "not_scheduled" });
  });
  it("hands a resumed tab forward without letting a late release delete its replacement", async () => {
    const { client, calls } = fixture();
    expect(await openStation(client, { ...lease, previousLeaseId: "prior" })).toEqual({ status: "claimed" });
    expect(calls.find(c => c.sql.includes("AS busy"))?.args.at(-1)).toEqual(["current", "prior"]);
    expect(calls.at(-1)?.args.at(-1)).toBe("prior");
    await releaseStation(client, { ...lease, leaseId: "prior" });
    expect(calls.at(-1)?.args).toEqual(["team", "2027test", "2027test_qm1", "frc3B", "prior"]);
    expect(calls.at(-1)?.sql).toContain("user_id=current_app_user_id()");
  });
});

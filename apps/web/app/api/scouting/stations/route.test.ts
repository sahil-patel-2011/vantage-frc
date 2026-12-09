import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const fake = vi.hoisted(() => ({ session: vi.fn(), policy: vi.fn(), query: vi.fn(), scope: vi.fn(),
  member: true, installed: true, scheduled: true, reported: false, editing: false, busy: false }));
vi.mock("@vantage/core", () => ({ auth: { api: { getSession: fake.session } }, assertOrgAuthentication: fake.policy }));
vi.mock("@vantage/db", async original => ({ ...await original<Record<string,unknown>>(),
  withRls: async (scope: unknown, work: (c: unknown) => Promise<unknown>) => { fake.scope(scope); return work({ query: fake.query }); } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
const orgId = "11111111-1111-4111-8111-111111111111", userId = "22222222-2222-4222-8222-222222222222";
const leaseId = "33333333-3333-4333-8333-333333333333";
const eventKey = "2026test", matchKey = "2026test_qm1", teamKey = "frc254";
const url = "https://vantage.example/api/scouting/stations";
const body = { orgId, eventKey, matchKey, teamKey, leaseId, action: "open" };
const open = (extra = {}) => POST(new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, ...extra }) }));
const read = () => GET(new Request(`${url}?${new URLSearchParams({ orgId, eventKey })}`));
const calls = (text: string) => fake.query.mock.calls.filter(([sql]) => String(sql).includes(text));
beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(fake, { member: true, installed: true, scheduled: true, reported: false, busy: false, editing: false });
  fake.session.mockResolvedValue({ user: { id: userId }, session: { id: "session" } });
  fake.query.mockImplementation(async (sql: string) => {
    if (sql.includes("FROM memberships")) return { rowCount: Number(fake.member) };
    if (sql.includes("to_regclass")) return { rows: [{ installed: fake.installed }] };
    if (sql.includes("FROM matches_ref")) return { rows: fake.scheduled ? [{ compLevel:"qm", redAlliance: { team_keys: ["", teamKey] }, blueAlliance: [] }] : [] };
    if (sql.includes("AS editing")) return { rows: [{ reported: fake.reported, editing: fake.editing }] };
    if (sql.includes("AS busy")) return { rows: [{ busy: fake.busy }] };
    if (sql.includes("SELECT DISTINCT")) return { rows: [{ matchKey, teamKey }] };
    return { rows: [], rowCount: 1 };
  });
});
describe("station coordination API", () => {
  it("checks session, membership and org authentication before reading coverage", async () => {
    fake.session.mockResolvedValueOnce(null); expect((await read()).status).toBe(401);
    fake.member = false; expect((await read()).status).toBe(403);
    expect(calls("FROM match_scout_entries")).toHaveLength(0);
    fake.member = true;
    const response = await read();
    expect(await response.json()).toEqual({ orgId, eventKey, scouted: [{ matchKey, teamKey }], active: [] });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(fake.scope).toHaveBeenLastCalledWith({ orgId, userId });
    expect(fake.policy).toHaveBeenCalled();
    expect(calls("FROM match_scout_entries")[0]?.[1]).toEqual([orgId, eventKey]);
    expect(calls("FROM scout_station_presence")[0]?.[0]).toContain("expires_at>now()");
  });
  it("still reads confirmed coverage without an installed presence store; does not advertise an empty live board", async () => {
    fake.installed = false;
    expect(await (await read()).json()).toMatchObject({ active: null, scouted: [{ matchKey, teamKey }] });
    expect(await (await open()).json()).toEqual({ status: "unchecked" });
    expect(calls("INSERT INTO")).toHaveLength(0);
  });
  it("requires a deliberate override for an existing report or another active scout", async () => {
    fake.reported = true;
    expect(await (await open()).json()).toEqual({ status: "conflict", reason: "reported" });
    fake.reported = false; fake.busy = true;
    expect(await (await open()).json()).toEqual({ status: "conflict", reason: "active" });
    expect(calls("INSERT INTO")).toHaveLength(0);
    expect(await (await open({ duplicate: true })).json()).toEqual({ status: "claimed" });
    const insert = calls("INSERT INTO scout_station_presence")[0]!;
    expect(insert[1]).toEqual([orgId, eventKey, matchKey, teamKey, leaseId]);
    expect(insert[0]).toContain("interval '75 seconds'");
    expect(calls("pg_advisory_xact_lock")).toHaveLength(3);
  });
  it("reopens a correction only when the server recognizes the author and client ID of that exact robot", async () => {
    fake.reported = true;
    expect(await (await open({ clientId: "other-id" })).json()).toMatchObject({ status: "conflict" });
    fake.editing = true;
    expect(await (await open({ clientId: "my-id" })).json()).toMatchObject({ status: "claimed" });
    const check = calls("AS editing")[1]!;
    expect(check[0]).toContain("scout_user_id=current_app_user_id()");
    expect(check[1]).toEqual([orgId, eventKey, matchKey, [teamKey], "my-id"]);
  });
  it("does not claim unscheduled robots; delayed cleanup releases only this person's exact lease", async () => {
    fake.scheduled = false;
    expect(await (await open()).json()).toEqual({ status: "unchecked" });
    expect(calls("INSERT INTO")).toHaveLength(0);
    expect(await (await open({ action: "release" })).json()).toEqual({ status: "released" });
    const remove = calls("DELETE FROM scout_station_presence")[0]!;
    expect(remove[1]).toEqual([orgId, eventKey, matchKey, teamKey, leaseId]);
    expect(remove[0]).toContain("user_id=current_app_user_id()");
  });
  it("refuses cross-event claims, forged user IDs and malformed team keys before DB access", async () => {
    expect((await open({ matchKey: "2026other_qm1" })).status).toBe(400);
    expect((await open({ userId })).status).toBe(400);
    expect((await open({ teamKey: "frc00" })).status).toBe(400);
    expect(fake.query).not.toHaveBeenCalled();
  });
});

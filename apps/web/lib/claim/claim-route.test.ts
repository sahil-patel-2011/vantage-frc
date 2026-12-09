import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER = "11111111-1111-4111-8111-111111111111";
const ORG = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({
  session: { user: { id: "11111111-1111-4111-8111-111111111111" } } as { user: { id: string } } | null,
  claims: 0,
  acceptances: 0,
  queries: [] as Array<{ sql: string; params: unknown[] }>,
  failAttestationInsert: null as null | { code: string; message: string },
  /** Platform admins still create a team directly; everyone else files a request (0733). */
  platformAdmin: true,
  signupOpen: false,
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("../provisioning/start", () => ({ startTeamProvisioning: vi.fn(async () => undefined) }));
vi.mock("../provisioning/defaults", () => ({ initializeTeamDefaults: vi.fn(async () => undefined) }));

vi.mock("@vantage/core", () => ({
  auth: { api: { getSession: async () => state.session } },
  isPublicSignupOpen: () => state.signupOpen,
  assertLegalAccepted: (flags: { termsAccepted?: boolean; privacyAccepted?: boolean }) => {
    if (flags.termsAccepted !== true || flags.privacyAccepted !== true) {
      throw new Error("Agree to the Terms of Service and the Privacy Policy to continue.");
    }
  },
  recordLegalAcceptance: async () => { state.acceptances++; },
  claimFrcTeamWorkspace: async () => {
    state.claims += 1;
    return "22222222-2222-4222-8222-222222222222";
  },
}));

vi.mock("@vantage/db", () => ({
  withRls: async (_context: unknown, work: (client: unknown) => Promise<unknown>) =>
    work({
      query: async (sql: string, params: unknown[] = []) => {
        state.queries.push({ sql, params });
        if (sql.includes("INSERT INTO team_claim_attestations") && state.failAttestationInsert) {
          throw Object.assign(new Error(state.failAttestationInsert.message), {
            code: state.failAttestationInsert.code,
          });
        }
        if (sql.includes("has_org_capability")) return { rows: [{ allowed: true }], rowCount: 1 };
        if (sql.includes("is_platform_admin()")) return { rows: [{ allowed: state.platformAdmin }], rowCount: 1 };
        if (sql.includes("request_team_setup")) return { rows: [{ id: "33333333-3333-4333-8333-333333333333" }], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      },
    }),
}));

const { POST } = await import("../../app/api/organizations/claim/route");
const { TEAM_CLAIM_STATEMENT_VERSION, teamClaimStatement } = await import("./attestation");

function post(body: Record<string, unknown>, ip?: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (ip) headers["x-forwarded-for"] = ip;
  return POST(
    new Request("http://localhost/api/organizations/claim", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

const valid = {
  name: "Test Robotics",
  slug: "test-robotics",
  teamNumber: 9999,
  termsAccepted: true,
  privacyAccepted: true,
  authorizationAcknowledged: true,
  attestationVersion: TEAM_CLAIM_STATEMENT_VERSION,
};

const attestationInserts = () => state.queries.filter((q) => q.sql.includes("INSERT INTO team_claim_attestations"));

beforeEach(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "claim-route-unit-test-secret");
  state.session = { user: { id: USER } };
  state.claims = 0;
  state.acceptances = 0;
  state.queries = [];
  state.failAttestationInsert = null;
  state.platformAdmin = true;
  state.signupOpen = false;
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/organizations/claim — a request, not a claim, for everyone else", () => {
  it("files a team request for the platform admins and creates no team", async () => {
    state.platformAdmin = false;
    state.signupOpen = true;
    const response = await post({ ...valid, teamNumber: 7777, name: "Robo Ravens" }, "203.0.113.9");
    expect(response.status).toBe(202);
    const body = (await response.json()) as { requested?: boolean; teamNumber?: number };
    expect(body).toMatchObject({ requested: true, teamNumber: 7777 });
    expect(state.claims).toBe(0);
    expect(attestationInserts()).toHaveLength(0);
    const request = state.queries.find((q) => q.sql.includes("request_team_setup"));
    expect(request?.params[0]).toBe(7777);
    expect(request?.params[4]).toBe("Robo Ravens");
  });
  it("does not file a request or record consent from a stale form after registration closes", async () => {
    state.platformAdmin = false;
    const response = await post(valid);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "public_signup_closed" });
    expect(state.claims).toBe(0);
    expect(state.acceptances).toBe(0);
    expect(state.queries.map(q => q.sql)).toEqual(["SELECT is_platform_admin() AS allowed"]);
  });
});

describe("POST /api/organizations/claim — authorization statement", () => {
  it("rejects a claim with no acknowledgement (400) and writes nothing", async () => {
    const body: Record<string, unknown> = { ...valid };
    delete body.authorizationAcknowledged;
    const response = await post(body);
    expect(response.status).toBe(400);
    const data = (await response.json()) as { error: string; field?: string };
    expect(data.field).toBe("authorization");
    expect(data.error).toMatch(/authorized/i);
    expect(state.claims).toBe(0);
    expect(state.queries).toHaveLength(0);
  });

  it("rejects an acknowledgement that is not literally true", async () => {
    for (const value of [false, "true", 1, null]) {
      const response = await post({ ...valid, authorizationAcknowledged: value });
      expect(response.status, String(value)).toBe(400);
    }
    expect(state.claims).toBe(0);
  });

  it("rejects an out-of-date statement version", async () => {
    const response = await post({ ...valid, attestationVersion: "2000-01-01.1" });
    expect(response.status).toBe(400);
    expect(state.claims).toBe(0);
  });

  it("still requires both legal consents", async () => {
    const response = await post({ ...valid, privacyAccepted: false });
    expect(response.status).toBe(400);
    expect(state.claims).toBe(0);
  });

  it("returns 401 without a session", async () => {
    state.session = null;
    const response = await post(valid);
    expect(response.status).toBe(401);
  });

  it("claims and records the server-built statement with a hashed IP, never the raw IP", async () => {
    const response = await post({ ...valid, statement: "I am definitely not lying" }, "203.0.113.7");
    expect(response.status).toBe(201);
    expect(((await response.json()) as { id: string }).id).toBe(ORG);
    const inserts = attestationInserts();
    expect(inserts).toHaveLength(1);
    const [orgId, userId, teamNumber, version, statement, ipHash] = inserts[0]!.params;
    expect(orgId).toBe(ORG);
    expect(userId).toBe(USER);
    expect(teamNumber).toBe(9999);
    expect(version).toBe(TEAM_CLAIM_STATEMENT_VERSION);
    expect(statement).toBe(teamClaimStatement(9999));
    expect(ipHash).toMatch(/^[0-9a-f]{20}$/);
    expect(JSON.stringify(inserts[0]!.params)).not.toContain("203.0.113.7");
  });

  it("stores no IP hash when the request carries no address", async () => {
    const response = await post(valid);
    expect(response.status).toBe(201);
    expect(attestationInserts()[0]!.params[5]).toBeNull();
  });

  it("creates a random encrypted join code, off, when blank and keeps a chosen one (leading zero too) on", async () => {
    const { decryptTeamPin } = await import("../team/join-code");
    for (const joinPin of [undefined, "001234"]) {
      state.queries = [];
      const response = await post({ ...valid, joinPin });
      expect(response.status).toBe(201);
      const insert = state.queries.find((query) => query.sql.includes("INSERT INTO team_join_codes"));
      expect(insert).toBeDefined();
      const [orgId, pin, encrypted, enabled] = insert!.params;
      expect(orgId).toBe(ORG);
      expect(pin).toMatch(/^\d{6}$/);
      expect(decryptTeamPin(String(encrypted))).toBe(pin);
      // A blank code is made but stays off until the owner turns it on (QA A3-01).
      expect(enabled).toBe(Boolean(joinPin));
      if (joinPin) expect(pin).toBe(joinPin);
      expect(await response.text()).not.toContain(String(pin));
    }
  });

  it("fails the claim (503, setup) when the attestation table is not migrated", async () => {
    state.failAttestationInsert = { code: "42P01", message: 'relation "team_claim_attestations" does not exist' };
    const response = await post(valid);
    expect(response.status).toBe(503);
    const data = (await response.json()) as { error: string; setupRequired?: boolean };
    expect(data.setupRequired).toBe(true);
    expect(data.error).not.toMatch(/relation/);
  });
});

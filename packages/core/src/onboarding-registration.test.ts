import type { PoolClient } from "@neondatabase/serverless";
import { afterEach, expect, it, vi } from "vitest";
import { completeOnboarding } from "./onboarding";

afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
it.each([
  { open: false, exists: false, setup: false, withdraw: false },
  { open: false, exists: true, setup: false, withdraw: true },
  { open: true, exists: false, setup: true, withdraw: true },
])("saves the profile but only submits a missing team under open registration: %o", async ({ open, exists, setup, withdraw }) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
  vi.stubEnv("VANTAGE_PUBLIC_SIGNUP", open ? "open" : "closed");
  vi.stubEnv("VANTAGE_PRODUCTION_VERIFIED", "1");
  vi.stubEnv("VANTAGE_LOCAL_ACCEPTANCE_SIGNUP", "");
  const calls: string[] = [];
  const client = { query: async (sql: string) => {
    calls.push(sql);
    if (sql.includes("FROM team_setup_requests")) return { rows: [{ id: "old", teamNumber: 1, status: "pending" }] };
    if (sql.includes("request_workspace_access") && !exists) throw new Error("No Vantage workspace exists for this team");
    return { rows: [], rowCount: 0 };
  } } as unknown as PoolClient;
  const result = await completeOnboarding(client, "fixture", {
    firstName: "Example", lastName: "Scout", dateOfBirth: "2010-03-01", gender: "prefer_not_to_say",
    preferredTeamNumber: 254, teamRole: "student", primaryFocus: "competition", termsAccepted: true, privacyAccepted: true,
  });
  expect(calls.some(sql => sql.includes("INSERT INTO profiles("))).toBe(true);
  expect(calls.some(sql => sql.includes("request_workspace_access"))).toBe(true);
  expect(calls.some(sql => sql.includes("SELECT request_team_setup"))).toBe(setup);
  expect(calls.some(sql => sql.includes("withdraw_team_setup_request"))).toBe(withdraw);
  expect(result.publicSignupOpen).toBe(open);
  expect(Boolean(result.workspaceMissing)).toBe(!exists);
});

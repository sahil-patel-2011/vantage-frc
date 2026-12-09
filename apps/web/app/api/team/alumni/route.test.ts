import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";
const state = vi.hoisted(() => ({ user: "scout" as string | null, err: null as Error | null }));
vi.mock("@vantage/core", () => ({
  auth: { api: { getSession: async () => (state.user ? { user: { id: state.user } } : null) } },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@vantage/db", () => ({
  withRls: async () => {
    if (state.err) throw state.err;
    return { alumni: [], viewerId: "scout" };
  },
}));
beforeEach(() => {
  state.user = "scout";
  state.err = null;
});
const read = () =>
  GET(new Request("https://vantage.example/api/team/alumni?orgId=11111111-1111-4111-8111-111111111111"));
it("distinguishes a denial from an unavailable directory so offline fallback cannot reopen refused contacts", async () => {
  state.user = null;
  expect((await read()).status).toBe(401);
  state.user = "scout";
  state.err = new Error("Organization access denied");
  expect((await read()).status).toBe(403);
  state.err = Object.assign(new Error("not permitted"), { code: "42501" });
  expect((await read()).status).toBe(403);
  state.err = Object.assign(new Error("connection interrupted"), { code: "08006" });
  expect((await read()).status).toBe(503);
  state.err = null;
  const r = await read();
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toContain("no-store");
});

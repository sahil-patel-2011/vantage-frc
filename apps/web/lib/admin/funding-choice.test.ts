import { it, expect } from "vitest";
import { parseGiftInput, type KeyPool } from "./ai-credits";
import { audienceInput } from "../scouting/audience";
const orgId = "11111111-1111-4111-8111-111111111111",
  id = "22222222-2222-4222-8222-222222222222";
const pool: KeyPool = {
  ready: true,
  unlisted: [],
  keys: [
    {
      id,
      family: "claude",
      provider: "anthropic",
      source: "vault",
      label: "Team fund",
      configured: true,
      enabled: true,
      priority: 1,
      envName: null,
      lastUsedAt: null,
      degradedAt: null,
      degradedReason: null,
      usedUsd: 0,
      calls: 0,
    },
  ],
};
it("binds a gift to the selected enabled key or preserves an explicitly unbound pool", () => {
  expect(parseGiftInput({ orgId, amountUsd: "7.25", fundingKeyId: id, requestId: id }, pool)).toMatchObject({
    amountUsd: 7.25,
    fundingKeyId: id,
    requestId: id,
  });
  expect(parseGiftInput({ orgId }, pool).fundingKeyId).toBeNull();
  expect(() => parseGiftInput({ orgId, fundingKeyId: orgId }, pool)).toThrow(/funding key/);
  expect(() => parseGiftInput({ orgId, amountUsd: -1 }, pool)).toThrow();
});
it("accepts legacy explicit choices but never widens a missing or invalid audience", () => {
  expect(audienceInput({})).toBeNull();
  expect(audienceInput({ enabled: false })).toEqual({
    audience: "private",
    recipient: null,
    includePit: false,
  });
  expect(audienceInput({ audience: "team", recipientNumber: "x" })).toBeNull();
  expect(audienceInput({ audience: "team", recipientNumber: 254, includePit: true })).toEqual({
    audience: "team",
    recipient: 254,
    includePit: true,
  });
});

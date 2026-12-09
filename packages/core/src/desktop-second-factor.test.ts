import type { PoolClient } from "@neondatabase/serverless";
import { it, expect, vi } from "vitest";
import { desktopSecondFactor, encryptMfaSecret, totpAt } from "./mfa";
it("requires a fresh factor when enrolled; no successful desktop approval can reuse its TOTP step", async () => {
  const secret = "JBSWY3DPEHPK3PXP",
    hash = encryptMfaSecret(secret);
  let step: string | null = null;
  const query = vi.fn(async (sql: string, args: unknown[]) => {
    if (sql.startsWith("SELECT"))
      return { rows: [{ encrypted_secret: hash, desktop_approval_step: step }], rowCount: 1 };
    if (sql.startsWith("UPDATE user_mfa")) step = String(args[1]);
    return { rows: [], rowCount: 0 };
  });
  const client = { query } as unknown as PoolClient;
  expect(await desktopSecondFactor(client, "person", "")).toBe("required");
  expect(await desktopSecondFactor(client, "person", "wrong")).toBe("invalid");
  const { code } = totpAt(secret);
  expect(await desktopSecondFactor(client, "person", code)).toBe("ok");
  expect(await desktopSecondFactor(client, "person", code)).toBe("invalid");
});

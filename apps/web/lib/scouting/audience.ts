import type { PoolClient } from "@neondatabase/serverless";

export type Audience = "private" | "team" | "network";
export type AudienceSettings = {
  audience: Audience;
  enabled: boolean;
  recipientNumber?: number | null;
  canManage: boolean;
  includePit?: boolean;
};
export function audienceInput(body: {
  audience?: unknown;
  enabled?: unknown;
  recipientNumber?: unknown;
  includePit?: unknown;
}) {
  const audience =
    body.audience ?? (typeof body.enabled === "boolean" ? (body.enabled ? "network" : "private") : null);
  if (audience !== "private" && audience !== "team" && audience !== "network") return null;
  const recipient =
    audience === "team" && /^\d{1,5}$/.test(String(body.recipientNumber))
      ? Number(body.recipientNumber)
      : null;
  if (audience === "team" && !recipient) return null;
  return { audience, recipient, includePit: audience !== "private" && body.includePit === true };
}
export async function scoutAudience(
  client: PoolClient,
  orgId: string,
  change?: NonNullable<ReturnType<typeof audienceInput>>,
) {
  const result = change
    ? await client.query<{ settings: AudienceSettings }>(
        "SELECT set_scout_audience($1::uuid,$2::text,$3::int,$4::boolean) AS settings",
        [orgId, change.audience, change.recipient, change.includePit],
      )
    : await client.query<{ settings: AudienceSettings }>(
        "SELECT scout_audience_settings($1::uuid) AS settings",
        [orgId],
      );
  return result.rows[0]!.settings;
}

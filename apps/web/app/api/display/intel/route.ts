// Pit TV: the stored prediction and opponent tendencies for one match (lib/display/match-intel.ts).
//
// Same two access paths as /api/display/stage: a read-only TV token (the SECURITY DEFINER
// get_display_match_intel, migration 0685) or a signed-in member with orgId. Until 0685 is
// applied the token path answers { intel: null } and the TV simply leaves the section out.

import { auth } from "@vantage/core";
import { withRls } from "@vantage/db";
import { getDisplayPool } from "@vantage/db/display";
import { headers } from "next/headers";
import { loadDisplayMatchIntel, publicMatchIntel } from "../../../../lib/display/match-intel";
import { publicErrorMessage } from "../../../../lib/security/public-error";
import { readScoreInputs, tvScore, type MatchScoreInputs } from "../../../../lib/strategy/match-score-feed";

const MATCH_KEY = /^[0-9]{4}[a-z0-9]{1,16}_[a-z]{1,3}[0-9]{1,3}(m[0-9]{1,3})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingFunction(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "42883";
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const matchKey = url.searchParams.get("matchKey") ?? "";
    if (!MATCH_KEY.test(matchKey)) return Response.json({ error: "A match is required." }, { status: 400 });

    const token = url.searchParams.get("token");
    if (token) {
      try {
        const pool = getDisplayPool();
        const result = await pool.query<{ intel: unknown; feed?: MatchScoreInputs | null }>(
          "SELECT get_display_match_intel($1,$2) AS intel, get_display_score_inputs($1,$2) AS feed", [token, matchKey]
        ).catch(error => {
          if (!isMissingFunction(error)) throw error;
          return pool.query<{ intel: unknown; feed?: null }>("SELECT get_display_match_intel($1,$2) AS intel", [token, matchKey]);
        });
        const row = result.rows[0];
        return Response.json({ intel: publicMatchIntel(row?.intel), forecast: tvScore(row?.feed ?? null) }, { headers: { "cache-control": "private, no-store" } });
      } catch (error) {
        if (isMissingFunction(error)) return Response.json({ intel: null });
        throw error;
      }
    }

    const session = await auth.api.getSession({ headers: await headers() });
    const orgId = url.searchParams.get("orgId") ?? "";
    if (!session || !UUID.test(orgId)) {
      return Response.json({ error: "Sign in and choose a team first." }, { status: 401 });
    }
    const data = await withRls({ userId: session.user.id, orgId }, async client => ({
      intel: publicMatchIntel(await loadDisplayMatchIntel(client, orgId, matchKey)),
      forecast: tvScore(await readScoreInputs(client, matchKey)),
    }));
    return Response.json(data, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return Response.json({ error: publicErrorMessage(error, "Match notes unavailable") }, { status: 400 });
  }
}

import type { PoolClient } from "@neondatabase/serverless";
import { CACHED_MATCH_LINEUP_SQL } from "../scouting/cached-match-lineup-sql";
import { observableMatchSql } from "../scouting/scouted-counts";
import { summarizePlacementEvidence, type PlacementReport } from "./placement-evidence";

/** Read the submitted version's marked counters, or the earlier practice template's observed-count
 * contract. A custom number question with the same key is not a placement observation. */
export async function loadPlacementEvidence(client: PoolClient, input: { orgId: string; eventKey: string; teamKeys?: string[]; excludeMatch?: string }) {
  const requested = new Map(input.teamKeys?.map(key => [key.toLowerCase(), key] as const));
  const rows = await client.query<PlacementReport>(
    `SELECT lower(e.team_key) AS "teamKey", e.match_key AS "matchKey", e.confidence,
            CASE WHEN s.schema->'fields' @> '[{"key":"placements_made","type":"counter","config":{"placementObservation":"made","requireObservation":true}}]'::jsonb
                   OR s.schema->'fields' @> '[{"key":"placements_made","type":"counter","config":{"requireObservation":true,"integer":true,"min":0,"officialComparison":"none"}}]'::jsonb
                 THEN e.payload->'placements_made' END AS made,
            CASE WHEN s.schema->'fields' @> '[{"key":"placements_missed","type":"counter","config":{"placementObservation":"missed","requireObservation":true}}]'::jsonb
                   OR s.schema->'fields' @> '[{"key":"placements_missed","type":"counter","config":{"requireObservation":true,"integer":true,"min":0,"officialComparison":"none"}}]'::jsonb
                 THEN e.payload->'placements_missed' END AS missed
       FROM match_scout_entries e JOIN scout_schemas s ON s.id=e.schema_id AND s.org_id=e.org_id AND s.type='match'
       JOIN matches_ref m ON m.match_key=e.match_key AND m.event_key=e.event_key
       ${CACHED_MATCH_LINEUP_SQL}
      WHERE e.org_id=$1::uuid AND e.event_key=$2::text AND ($3::text[] IS NULL OR lower(e.team_key)=ANY($3::text[]))
        AND e.match_key IS DISTINCT FROM $4::text
        AND (e.payload ? 'placements_made' OR e.payload ? 'placements_missed')
        AND lower(e.team_key)=ANY(lineup.red || lineup.blue)
        AND ${observableMatchSql("m")}`,
    [input.orgId, input.eventKey, input.teamKeys ? [...requested.keys()] : null, input.excludeMatch ?? null],
  );
  return summarizePlacementEvidence(rows.rows).map(row => ({ ...row, teamKey: requested.get(row.teamKey) ?? row.teamKey }));
}

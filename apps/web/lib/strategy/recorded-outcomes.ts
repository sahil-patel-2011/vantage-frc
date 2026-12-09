import type { PoolClient } from "@neondatabase/serverless";

type RecordedOutcome = {
  matchKey: string; modelVersion: string; pRed: number; winner: "red" | "blue";
  predictedAt: string; startedAt: string; compLevel: string; matchNumber: number;
  redAlliance: unknown; blueAlliance: unknown;
};

/** Grade Strategy's winner calls, not practice attempts or the separate Home score model.
 * Filter before choosing the latest row so a later hindsight run cannot mask an eligible model. */
export async function readRecordedOutcomes(client: PoolClient, orgId: string, options: {
  eventKey?: string; perModel?: boolean; limit?: number; includeLineups?: boolean;
} = {}): Promise<RecordedOutcome[]> {
  const result = await client.query<RecordedOutcome>(
    `SELECT * FROM (
       SELECT DISTINCT ON (p.match_key, CASE WHEN $3::boolean THEN p.model_version ELSE '' END)
         p.match_key AS "matchKey", p.model_version AS "modelVersion", p.p_red AS "pRed",
         m.winning_alliance AS winner, p.scored_at::text AS "predictedAt", m.actual_time::text AS "startedAt",
         m.actual_time AS started, m.comp_level AS "compLevel", m.match_number AS "matchNumber",
         CASE WHEN $5::boolean THEN m.red_alliance END AS "redAlliance",
         CASE WHEN $5::boolean THEN m.blue_alliance END AS "blueAlliance"
       FROM predictions p JOIN matches_ref m ON m.match_key=p.match_key
       WHERE p.org_id=$1::uuid AND ($2::text IS NULL OR m.event_key=$2::text) AND NOT m.placeholder
         AND p.scored_at<m.actual_time AND m.actual_time<=now() AND m.winning_alliance IN ('red','blue')
         AND p.p_red BETWEEN 0 AND 1
         AND COALESCE(p.model_version,'') !~* 'demo' AND COALESCE(p.caveats::text,'') !~* 'demo'
       ORDER BY p.match_key, CASE WHEN $3::boolean THEN p.model_version ELSE '' END, p.scored_at DESC, p.id DESC
     ) eligible ORDER BY started DESC,"matchKey","modelVersion" LIMIT $4::int`,
    [orgId, options.eventKey ?? null, options.perModel ?? false, options.limit ?? null, options.includeLineups ?? false],
  );
  return result.rows;
}

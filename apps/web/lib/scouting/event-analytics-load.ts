import type { PoolClient } from "@neondatabase/serverless";
import { isLayoutOnlyField, type FieldDefinition } from "@vantage/scouting";
import { isScoutIdentityField } from "@vantage/scouting/identity";
import { officialComparisonForField } from "@vantage/scouting/official-fields";
import type { EventAnalytics, QuestionCoverage, ScoutTargetCount } from "./event-analytics";
import { loadEventValidations } from "./event-validation-load";
import { loadLeadSummary } from "./lead-summary-load";
import { CACHED_MATCH_LINEUP_SQL } from "./cached-match-lineup-sql";
import { loadScoutingTotals, observableMatchSql } from "./scouted-counts";
import { loadPlacementEvidence } from "../strategy/placement-evidence-load";

type Question = Omit<QuestionCoverage, "agreed" | "conflicts" | "measured"> & {
  field: FieldDefinition; measured: QuestionCoverage["measured"] | null;
};

/** Counts stay on the original form. A backup scout adds a report but not another robot-match. */
export async function loadEventAnalytics(client: PoolClient, input: { orgId: string; userId: string; eventKey?: string }): Promise<EventAnalytics | null> {
  const summary = await loadLeadSummary(client, input);
  if (summary.status !== "ready") return null;
  const { eventKey } = summary;
  const [totals, placements, validations, targets, questions] = await Promise.all([
    loadScoutingTotals(client, { orgId: input.orgId, eventKey }),
    loadPlacementEvidence(client, { orgId: input.orgId, eventKey }),
    loadEventValidations(client, input.orgId, eventKey),
    client.query<ScoutTargetCount & { userId: string }>(
      `WITH reported AS (
         SELECT e.scout_user_id, lower(e.team_key) AS team_key, e.match_key FROM match_scout_entries e
           JOIN matches_ref m ON m.match_key=e.match_key AND m.event_key=e.event_key
          WHERE e.org_id=$1::uuid AND e.event_key=$2::text AND ($3::uuid IS NULL OR e.scout_user_id=$3::uuid)
            AND ${observableMatchSql("m")}
         UNION ALL
         SELECT scout_user_id, lower(team_key), NULL::text FROM pit_scout_entries
          WHERE org_id=$1::uuid AND event_key=$2::text AND ($3::uuid IS NULL OR scout_user_id=$3::uuid)
       ) SELECT scout_user_id AS "userId", team_key AS "teamKey", count(DISTINCT match_key)::int AS "robotMatches",
                count(*) FILTER (WHERE match_key IS NULL)::int AS "pitReports"
           FROM reported GROUP BY scout_user_id, team_key ORDER BY team_key`,
      [input.orgId, eventKey, summary.canLead ? null : input.userId],
    ),
    client.query<Question>(
      `WITH reports AS (
         SELECT e.schema_id, lower(e.team_key) AS team_key, e.match_key, e.payload, e.confidence, 'match' AS kind,
                lower(e.team_key) = ANY(lineup.red || lineup.blue) AS on_field
           FROM match_scout_entries e
           JOIN matches_ref m ON m.match_key=e.match_key AND m.event_key=e.event_key
           ${CACHED_MATCH_LINEUP_SQL}
          WHERE e.org_id=$1::uuid AND e.event_key=$2::text AND ${observableMatchSql("m")}
         UNION ALL
         SELECT schema_id, lower(team_key), NULL::text, payload, confidence, 'pit', false FROM pit_scout_entries
          WHERE org_id=$1::uuid AND event_key=$2::text
       ), fields AS (
         SELECT s.id AS "schemaId", s.schema->>'title' AS form, s.version, r.kind, r.team_key, r.match_key,
                f->>'key' AS key, f->>'label' AS label, f AS field, r.confidence, r.on_field, r.payload->(f->>'key') AS answer
           FROM reports r JOIN scout_schemas s ON s.id=r.schema_id AND s.org_id=$1::uuid AND s.type::text=r.kind
           CROSS JOIN LATERAL jsonb_array_elements(s.schema->'fields') f
       ), marked AS (
         SELECT *, (answer IS NOT NULL AND answer NOT IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb)
                    AND (jsonb_typeof(answer)<>'string' OR btrim(answer #>> '{}')<>'')) AS answered
           FROM fields
       ), per_robot AS (
         SELECT "schemaId", key, team_key, match_key, min((answer #>> '{}')::numeric) AS value
           FROM marked WHERE on_field AND confidence IS DISTINCT FROM 'low'
            AND field->>'type' IN ('number','counter') AND field->'config'->'requireObservation'='true'::jsonb
            AND jsonb_typeof(answer)='number'
          GROUP BY "schemaId", key, team_key, match_key HAVING count(DISTINCT answer)=1
       ), measured AS (
         SELECT "schemaId", key, jsonb_build_object('robotMatches',count(*),'minimum',min(value),'maximum',max(value),'mean',round(avg(value),2)) AS measured
           FROM per_robot GROUP BY "schemaId", key
       ), coverage AS (
         SELECT "schemaId", form, version, kind, key, label, field, count(*)::int AS reports,
              count(*) FILTER (WHERE answered)::int AS answered,
              count(DISTINCT (team_key,match_key)) FILTER (WHERE answered AND (kind='pit' OR match_key IS NOT NULL))::int AS subjects,
              count(*) FILTER (WHERE answered AND confidence='low')::int AS "lowConfidence"
           FROM marked GROUP BY "schemaId", form, version, kind, key, label, field
       ) SELECT c.*, m.measured FROM coverage c LEFT JOIN measured m USING ("schemaId", key)
         ORDER BY answered DESC, form, version DESC, key, "schemaId"`,
      [input.orgId, eventKey],
    ),
  ]);
  const checks = new Map<string, { agreed: number; conflicts: number }>();
  const byScout = new Map<string, ScoutTargetCount[]>();
  for (const { userId, ...target } of targets.rows) {
    const list = byScout.get(userId) ?? [];
    list.push(target);
    byScout.set(userId, list);
  }
  for (const v of validations.rows) {
    if (v.status !== "match" && v.status !== "conflict") continue;
    const key = `${v.schemaId}:${v.fieldKey}`;
    const row = checks.get(key) ?? { agreed: 0, conflicts: 0 };
    if (v.status === "match") row.agreed++; else row.conflicts++;
    checks.set(key, row);
  }
  return {
    orgId: input.orgId, eventKey, eventName: summary.eventName, canLead: summary.canLead, totals, placements, match: summary.match,
    pit: { visited: summary.pit.visited, total: summary.pit.total, reports: summary.pit.reports },
    contributors: summary.scouts.map(({ userId, name, pitReports, matchReports }) => ({ userId, name, pitReports, matchReports, targets: byScout.get(userId) ?? [] })),
    questions: questions.rows.flatMap(({ field, measured, ...q }) => {
      if (isLayoutOnlyField(field) || isScoutIdentityField(field)) return [];
      const official = q.kind === "match" && officialComparisonForField(field).kind ? checks.get(`${q.schemaId}:${q.key}`) : null;
      return [{ ...q, ...(official ?? { agreed: 0, conflicts: 0 }), ...(measured ? { measured } : {}) }];
    }),
  };
}

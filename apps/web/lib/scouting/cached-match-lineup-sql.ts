/**
 * Membership counterpart of scheduledStationKeys for a matches_ref row aliased `m`.
 * Produces one row per match (even when both sides are empty), so joining it cannot
 * multiply reports. Only the first three slots on each side are field stations.
 */
export const CACHED_MATCH_LINEUP_SQL = `CROSS JOIN LATERAL (
  SELECT COALESCE(array_agg(lower(s.team_key) ORDER BY s.slot) FILTER (WHERE a.side='red'), ARRAY[]::text[]) AS red,
         COALESCE(array_agg(lower(s.team_key) ORDER BY s.slot) FILTER (WHERE a.side='blue'), ARRAY[]::text[]) AS blue
    FROM (VALUES ('red', m.red_alliance), ('blue', m.blue_alliance)) AS a(side, alliance)
   CROSS JOIN LATERAL jsonb_array_elements_text(CASE
     WHEN jsonb_typeof(a.alliance)='array' THEN a.alliance
     WHEN jsonb_typeof(a.alliance->'teamKeys')='array' THEN a.alliance->'teamKeys'
     WHEN jsonb_typeof(a.alliance->'team_keys')='array' THEN a.alliance->'team_keys'
     ELSE '[]'::jsonb END) WITH ORDINALITY AS s(team_key, slot)
   WHERE s.slot <= 3 AND lower(s.team_key) ~ '^frc[1-9][0-9]{0,4}[a-h]?$'
) AS lineup`;

import type { PoolClient } from "@neondatabase/serverless";
import type { FieldValidationStatus } from "@vantage/scouting/trust";

/** One official evidence filter for the quality tabs and their on-demand analysis. */
export function loadEventValidations(client: PoolClient, orgId: string, eventKey: string) {
  return client.query<{ schemaId: string; fieldKey: string; status: FieldValidationStatus }>(
    `SELECT e.schema_id AS "schemaId",v.field_key AS "fieldKey",v.status
     FROM scout_entry_validations v JOIN match_scout_entries e ON e.id=v.entry_id
     WHERE v.org_id=$1::uuid AND e.org_id=v.org_id AND e.event_key=$2::text AND v.official_source='tba'
       AND (v.detail LIKE '[robot-check-v3] %' OR v.detail LIKE 'Video re-scout: [robot-check-v3] %')
       AND NOT EXISTS (SELECT 1 FROM scout_field_policies p WHERE p.org_id=v.org_id AND p.schema_id=e.schema_id AND p.field_key=v.field_key AND NOT p.enabled)`,
    [orgId, eventKey],
  );
}

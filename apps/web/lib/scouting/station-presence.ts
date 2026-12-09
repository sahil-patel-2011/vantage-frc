import type { PoolClient } from "@neondatabase/serverless";
import { normalizeTeamKey } from "./scout-target";
import { excludedByLineup, scheduledStationKeys } from "./scheduled-stations";
import type { StationClaimResult, StationSnapshot, StationTarget } from "./station-coverage";
import { lockStation } from "./station-lock";

type Scope = { orgId: string; eventKey: string };
type Lease = Scope & StationTarget & { leaseId: string };

async function hasPresence(client: PoolClient) {
  const result = await client.query<{ installed: boolean }>(
    "SELECT to_regclass('public.scout_station_presence') IS NOT NULL AS installed");
  return result.rows[0]?.installed === true;
}

export async function readStationCoverage(client: PoolClient, scope: Scope): Promise<StationSnapshot> {
  const params = [scope.orgId, scope.eventKey];
  const scouted = await client.query<StationTarget>(
    'SELECT DISTINCT match_key AS "matchKey", team_key AS "teamKey" FROM match_scout_entries WHERE org_id=$1::uuid AND event_key=$2::text', params);
  const active = await hasPresence(client) ? (await client.query<StationTarget & { remainingMs: number }>(
    `SELECT match_key AS "matchKey", team_key AS "teamKey", ceil(extract(epoch FROM (max(expires_at)-now()))*1000)::int AS "remainingMs"
     FROM scout_station_presence WHERE org_id=$1::uuid AND event_key=$2::text AND expires_at>now()
     GROUP BY match_key,team_key`, params)).rows : null;
  return { ...scope, scouted: scouted.rows, active };
}

/** Called inside withRls's transaction. Serialize check + opening for this one robot only. */
export async function openStation(client: PoolClient, lease: Lease & { previousLeaseId?: string; duplicate: boolean; clientId?: string }): Promise<StationClaimResult> {
  const teamKey = normalizeTeamKey(lease.teamKey) ?? lease.teamKey;
  const params = [lease.orgId, lease.eventKey, lease.matchKey, teamKey];
  const aliases = [...new Set([teamKey, teamKey.toLowerCase()])];
  await lockStation(client, lease.orgId, lease.eventKey, lease.matchKey, teamKey);
  // An author reopening the exact report they will replace isn't adding coverage.
  const reports = await client.query<{ reported: boolean; editing: boolean }>(
    `SELECT count(*)>0 AS reported, COALESCE(bool_or(client_id=$5::text AND scout_user_id=current_app_user_id()),false) AS editing
     FROM match_scout_entries WHERE org_id=$1::uuid AND event_key=$2::text AND match_key=$3::text AND team_key=ANY($4::text[])`, [...params.slice(0, 3), aliases, lease.clientId ?? null]);
  const evidence = reports.rows[0];
  if (!lease.duplicate && evidence?.reported && !evidence.editing) return { status: "conflict", reason: "reported" };
  // Manual, not-yet-published targets still save locally but never invent a station on the board.
  const scheduled = await client.query<{ compLevel: string; redAlliance: unknown; blueAlliance: unknown }>(
    'SELECT comp_level AS "compLevel", red_alliance AS "redAlliance", blue_alliance AS "blueAlliance" FROM matches_ref WHERE event_key=$1::text AND match_key=$2::text', [lease.eventKey, lease.matchKey]);
  const match = scheduled.rows[0];
  if (match && excludedByLineup({ ...match, matchKey: lease.matchKey }, teamKey)) return { status: "not_scheduled" };
  if (!match || ![...scheduledStationKeys(match.redAlliance), ...scheduledStationKeys(match.blueAlliance)].some(team => team.toLowerCase() === teamKey.toLowerCase())) return { status: "unchecked" };
  if (!await hasPresence(client)) return { status: "unchecked" };
  if (!lease.duplicate && !evidence?.editing) {
    const active = await client.query<{ busy: boolean }>(
      `SELECT count(*)>0 AND NOT bool_or(user_id=current_app_user_id() AND lease_id=ANY($5::uuid[])) AS busy
       FROM scout_station_presence WHERE org_id=$1::uuid AND event_key=$2::text AND match_key=$3::text
       AND team_key=$4::text AND expires_at>now()`, [...params, [lease.leaseId, lease.previousLeaseId].filter(Boolean)]);
    if (active.rows[0]?.busy) return { status: "conflict", reason: "active" };
  }
  await client.query("DELETE FROM scout_station_presence WHERE org_id=$1::uuid AND user_id=current_app_user_id() AND expires_at<=now()", [lease.orgId]);
  const written = await client.query(
    `INSERT INTO scout_station_presence (org_id,user_id,event_key,match_key,team_key,lease_id,expires_at)
     VALUES ($1::uuid,current_app_user_id(),$2::text,$3::text,$4::text,$5::uuid,now()+interval '75 seconds')
     ON CONFLICT (org_id,user_id,lease_id) DO UPDATE SET expires_at=excluded.expires_at
     WHERE scout_station_presence.event_key=excluded.event_key AND scout_station_presence.match_key=excluded.match_key
       AND scout_station_presence.team_key=excluded.team_key`, [...params, lease.leaseId]);
  if (!written.rowCount) return { status: "unchecked" };
  // Reload / Quick ↔ full form hands this tab's lease forward. A late release from the old
  // screen can delete only its original token, never the station the new screen is using.
  if (lease.previousLeaseId && lease.previousLeaseId !== lease.leaseId) await client.query(
    `DELETE FROM scout_station_presence WHERE org_id=$1::uuid AND event_key=$2::text AND match_key=$3::text
     AND team_key=$4::text AND user_id=current_app_user_id() AND lease_id=$5::uuid`, [...params, lease.previousLeaseId]);
  return { status: "claimed" };
}

export async function releaseStation(client: PoolClient, lease: Lease) {
  if (await hasPresence(client)) await client.query(
    `DELETE FROM scout_station_presence WHERE org_id=$1::uuid AND user_id=current_app_user_id()
     AND event_key=$2::text AND match_key=$3::text AND team_key=$4::text AND lease_id=$5::uuid`,
    [lease.orgId, lease.eventKey, lease.matchKey, normalizeTeamKey(lease.teamKey) ?? lease.teamKey, lease.leaseId]);
}

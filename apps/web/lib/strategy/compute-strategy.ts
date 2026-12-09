import { matchStillAheadSql } from "../matches/match-ahead-sql";
import type { PoolClient } from "@neondatabase/serverless";
import { withSavepoint } from "@vantage/db";
import {
  buildAllianceMatchup,
  MIN_FIELD_SIZE,
  buildAllianceWinBreakdown,
  fieldCentre,
  shrinkageConstant,
  winLevers,
  buildOperationsFromScoutEntries,
  buildStrategyPlaybook,
  fieldRolesFromSchemaDefinitions,
  formatScoutProvenance,
  fuseSeasonSignals,
  opponentTendencies,
  pickListHintsForAlliance,
  predictMatch,
  selectStrategyEngine,
  toEngineSummary,
  type Alliance,
  type EventMetricRow,
  type MatchResultFact,
  type ScoutEntryRecord,
  type ScoutProvenanceRef,
  type TeamOperationalSignal,
  type YearMetricRow,
  MAX_SEASONS_COUNTED,
  teamTrend,
} from "@vantage/prediction-strategy";
import type { PrivateEdgeView } from "@vantage/prediction-strategy";
import { platformTbaEnvConfigured } from "@vantage/reference";
import type {
  ReferenceAccessInfo,
  StrategyEngineeringContext,
  StrategyGameRulesContext,
  StrategyPlaybookView,
  StrategyView,
  TbaAccessInfo,
} from "./types";
import { computePrivateEdgeView } from "./compute-private-edge";
import { matchSpecificPlan } from "./match-plan";
import { loadSeasonScales } from "./season-scales";
import { loadEntryValidations, trustScoutPayloads } from "../scouting-trust";
import { observableMatchSql } from "../scouting/scouted-counts";
import { CACHED_MATCH_LINEUP_SQL } from "../scouting/cached-match-lineup-sql";
import { scheduledTeamKeys } from "../scouting/scheduled-stations";
import type { SchemaDefinition } from "@vantage/scouting";
import {
  EMPTY_PREDICTION_COPY,
  EMPTY_PREDICTION_NO_RATINGS_COPY,
  EMPTY_PREDICTION_NO_SCHEDULE_COPY,
  EMPTY_PREDICTION_NO_SCHEDULE_SETUP_COPY,
  EMPTY_PREDICTION_SETUP_COPY,
} from "./prediction-empty-copy";
import { resolveActiveSeasonYear } from "@vantage/agent";
import { VANTAGE_PRODUCT_VERSION } from "../product-version";
import { loadEventScoring } from "../opr/alliance-results";
import { loadPlacementEvidence } from "./placement-evidence-load";
import { placementBriefing } from "./placement-evidence";

function tbaSlice(access: ReferenceAccessInfo): TbaAccessInfo {
  return {
    tbaConfigured: access.tbaConfigured,
    platformEnvKey: access.platformEnvKey,
    credentialAvailable: access.credentialAvailable,
    cacheHasSync: access.cacheHasSync,
  };
}

function normalizeScoutSource(
  source: string | null | undefined,
): ScoutEntryRecord["source"] {
  if (source === "manual" || source === "voice" || source === "import" || source === "video") {
    return source;
  }
  return undefined;
}

/** @deprecated Prefer resolveReferenceAccess — kept for callers that only need TBA. */
export async function resolveTbaAccess(
  client: PoolClient,
  orgId: string | null,
): Promise<TbaAccessInfo> {
  return tbaSlice(await resolveReferenceAccess(client, orgId));
}

/**
 * Honest TBA + Statbotics cache status.
 * Statbotics needs no API key; availability is whether Neon has cached rows.
 */
export async function resolveReferenceAccess(
  client: PoolClient,
  orgId: string | null,
): Promise<ReferenceAccessInfo> {
  const platformEnvKey = platformTbaEnvConfigured();
  let credentialAvailable = false;
  try {
    const credentials = await client.query<{ ok: boolean }>(
      `SELECT EXISTS(
         SELECT 1 FROM data_source_credentials
         WHERE source = 'tba'
           AND disabled_at IS NULL
           AND (org_id IS NULL OR org_id IS NOT DISTINCT FROM $1::uuid)
       ) AS ok`,
      [orgId],
    );
    credentialAvailable = Boolean(credentials.rows[0]?.ok);
  } catch {
    // stays false
  }
  // sync_cursors is worker-private; infer cache from readable reference tables.
  const cache = await client.query<{ ok: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM matches_ref LIMIT 1)
            OR EXISTS(SELECT 1 FROM team_event_metrics LIMIT 1) AS ok`,
  );
  const cacheHasSync = Boolean(cache.rows[0]?.ok);

  let eventMetricRows = 0;
  let yearMetricRows = 0;
  try {
    const statCounts = await client.query<{
      eventMetricRows: number;
      yearMetricRows: number;
    }>(
      `SELECT
         (SELECT COUNT(*)::int FROM team_event_metrics WHERE source = 'statbotics') AS "eventMetricRows",
         (SELECT COUNT(*)::int FROM team_year_metrics WHERE source = 'statbotics') AS "yearMetricRows"`,
    );
    eventMetricRows = Number(statCounts.rows[0]?.eventMetricRows ?? 0);
    yearMetricRows = Number(statCounts.rows[0]?.yearMetricRows ?? 0);
  } catch {
    // both stay 0
  }

  return {
    platformEnvKey,
    credentialAvailable,
    cacheHasSync,
    tbaConfigured: platformEnvKey || credentialAvailable || cacheHasSync,
    statbotics: {
      cacheHasMetrics: eventMetricRows > 0 || yearMetricRows > 0,
      eventMetricRows,
      yearMetricRows,
    },
  };
}

/** Load kickoff rules / design priorities for one seasonYear only — never mix prior seasons. */
export async function loadSeasonGameRules(
  client: PoolClient,
  orgId: string,
  seasonYear: number,
): Promise<StrategyGameRulesContext> {
  const kickoffHref = `/kickoff?orgId=${encodeURIComponent(orgId)}&season=${seasonYear}`;
  try {
    const [notes, priorities, intel] = await Promise.all([
      client.query<{
        id: string;
        question: string;
        answer: string;
        ruleRef: string;
        status: string;
      }>(
        `SELECT id, question, answer, rule_ref AS "ruleRef", status
         FROM kickoff_rule_notes
         WHERE org_id=$1::uuid AND season_year=$2
         ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, created_at DESC
         LIMIT 40`,
        [orgId, seasonYear],
      ),
      client.query<{
        id: string;
        capability: string;
        rationale: string;
        weight: number;
        status: string;
      }>(
        `SELECT id, capability, rationale, weight, status
         FROM design_priorities
         WHERE org_id=$1::uuid AND season_year=$2
         ORDER BY weight DESC, created_at ASC
         LIMIT 40`,
        [orgId, seasonYear],
      ),
      client.query<{ summary: { constraints?: string[] } | null }>(
        `SELECT summary FROM kickoff_game_intelligence
         WHERE org_id=$1::uuid AND season_year=$2
         ORDER BY created_at DESC LIMIT 1`,
        [orgId, seasonYear],
      ),
    ]);
    const constraints = Array.isArray(intel.rows[0]?.summary?.constraints)
      ? intel.rows[0]!.summary!.constraints!.map((row) => String(row).trim()).filter(Boolean)
      : [];
    const ruleNotes = notes.rows;
    const designPriorities = priorities.rows;
    if (!ruleNotes.length && !designPriorities.length && !constraints.length) {
      return {
        seasonYear,
        status: "empty",
        message: `No ${seasonYear} game rules or design priorities yet. Add them on Kickoff — strategy and CAD will not use prior-season rules.`,
        kickoffHref,
        constraints: [],
        ruleNotes: [],
        designPriorities: [],
      };
    }
    return {
      seasonYear,
      status: "ready",
      message: `${seasonYear} kickoff rules loaded (${constraints.length} constraint${constraints.length === 1 ? "" : "s"}, ${ruleNotes.length} note${ruleNotes.length === 1 ? "" : "s"}).`,
      kickoffHref,
      constraints,
      ruleNotes,
      designPriorities,
    };
  } catch {
    return {
      seasonYear,
      status: "setup_required",
      message: `Kickoff rules tables are not available yet for ${seasonYear}.`,
      kickoffHref,
      constraints: [],
      ruleNotes: [],
      designPriorities: [],
    };
  }
}

function normalizeConfidence(value: string | null): "high" | "normal" | "low" {
  if (value === "high" || value === "low") return value;
  return "normal";
}

async function loadScoutOperations(
  client: PoolClient,
  orgId: string,
  eventKey: string,
  teamKeys: string[],
  targetMatch: string,
): Promise<{
  operations: TeamOperationalSignal[];
  opponentFoulRisk: "low" | "medium" | "high" | "unknown";
  provenance: ScoutProvenanceRef[];
}> {
  if (!teamKeys.length) return { operations: [], opponentFoulRisk: "unknown", provenance: [] };

  const [matchRows, pitRows] = await Promise.all([
    client.query<{
      id: string;
      schemaId: string | null;
      teamKey: string;
      matchKey: string | null;
      scoutUserId: string | null;
      payload: Record<string, unknown>;
      confidence: string | null;
      updatedAt: string | null;
      source: string | null;
      videoReviewId: string | null;
      videoAtSeconds: number | null;
    }>(
      `SELECT e.id, e.schema_id AS "schemaId", target.team_key AS "teamKey", e.match_key AS "matchKey",
              e.scout_user_id::text AS "scoutUserId", e.payload, e.confidence,
              e.updated_at::text AS "updatedAt", e.source,
              e.video_review_id::text AS "videoReviewId", e.video_at_seconds AS "videoAtSeconds"
       FROM match_scout_entries e JOIN matches_ref m ON m.match_key=e.match_key AND m.event_key=e.event_key
       JOIN unnest($3::text[]) AS target(team_key) ON lower(target.team_key)=lower(e.team_key)
       ${CACHED_MATCH_LINEUP_SQL}
       WHERE e.org_id=$1::uuid AND e.event_key=$2::text AND e.match_key<>$4::text
         AND lower(e.team_key)=ANY(lineup.red || lineup.blue)
         AND ${observableMatchSql("m")}
       ORDER BY e.updated_at DESC, e.id
       LIMIT 400`,
      [orgId, eventKey, teamKeys, targetMatch],
    ),
    client.query<{
      id: string;
      schemaId: string | null;
      teamKey: string;
      scoutUserId: string | null;
      payload: Record<string, unknown>;
      confidence: string | null;
      updatedAt: string | null;
    }>(
      `SELECT id, schema_id AS "schemaId", target.team_key AS "teamKey", scout_user_id::text AS "scoutUserId",
              payload, confidence, updated_at::text AS "updatedAt"
       FROM pit_scout_entries e JOIN unnest($3::text[]) AS target(team_key) ON lower(target.team_key)=lower(e.team_key)
       WHERE org_id = $1 AND event_key = $2
       ORDER BY updated_at DESC
       LIMIT 200`,
      [orgId, eventKey, teamKeys],
    ),
  ]);

  const schemaIds = [...new Set([...matchRows.rows, ...pitRows.rows].flatMap(row => row.schemaId ? [row.schemaId] : []))];
  const schemas = schemaIds.length ? await client.query<{ id: string; schema: SchemaDefinition }>(
    `SELECT id, schema FROM scout_schemas WHERE org_id=$1::uuid AND id=ANY($2::uuid[])`, [orgId, schemaIds],
  ) : { rows: [] };
  const rolesBySchema = new Map(schemas.rows.map(s => [s.id, fieldRolesFromSchemaDefinitions([s.schema])] as const));
  const validations = await loadEntryValidations(
    client,
    orgId,
    matchRows.rows.map((row) => row.id),
  );
  const trustedByEntry = trustScoutPayloads(
    matchRows.rows.map((row) => ({ id: row.id, payload: row.payload ?? {} })),
    validations,
  );

  const conflictProvenance: ScoutProvenanceRef[] = [];
  const entries: ScoutEntryRecord[] = [
    ...matchRows.rows.map((row) => {
      const trusted = trustedByEntry.get(row.id);
      if (trusted?.excludedFields.length) {
        conflictProvenance.push({
          entryId: row.id,
          entryType: "match",
          teamKey: row.teamKey,
          matchKey: row.matchKey,
          scoutUserId: row.scoutUserId,
          influence: "tba_conflict_excluded",
          weight: 0,
          source: normalizeScoutSource(row.source),
          videoReviewId: row.videoReviewId,
          videoAtSeconds: row.videoAtSeconds,
        });
      }
      return {
        id: row.id,
        teamKey: row.teamKey,
        entryType: "match" as const,
        fieldRoles: row.schemaId ? rolesBySchema.get(row.schemaId) : undefined,
        matchKey: row.matchKey,
        scoutUserId: row.scoutUserId,
        payload: trusted?.trustedPayload ?? row.payload ?? {},
        confidence: normalizeConfidence(row.confidence),
        updatedAt: row.updatedAt,
        source: normalizeScoutSource(row.source),
        videoReviewId: row.videoReviewId,
        videoAtSeconds: row.videoAtSeconds,
      };
    }),
    ...pitRows.rows.map((row) => ({
      id: row.id,
      teamKey: row.teamKey,
      entryType: "pit" as const,
      fieldRoles: row.schemaId ? rolesBySchema.get(row.schemaId) : undefined,
      matchKey: null,
      scoutUserId: row.scoutUserId,
      payload: row.payload ?? {},
      confidence: normalizeConfidence(row.confidence),
      updatedAt: row.updatedAt,
    })),
  ];

  const built = buildOperationsFromScoutEntries(entries);
  const operations: TeamOperationalSignal[] = built.map((row) => ({
    teamKey: row.teamKey,
    scoutSample: row.scoutSample,
    reliability: row.reliability,
    foulRate: row.foulRate,
    qualityWeight: row.qualityWeight,
    autoCapability: row.autoCapability,
    teleopCapability: row.teleopCapability,
    endgameCapability: row.endgameCapability,
    defenseLikely: row.defenseLikely,
    pitNotes: row.pitNotes,
    scoutEntryIds: [...new Set(row.provenance.map((ref) => ref.entryId))],
    qualityNotes: [
      ...row.quality.transparency,
      ...(conflictProvenance.some((ref) => ref.teamKey === row.teamKey)
        ? [
            "Some scout fields contradicted TBA official results and were excluded from strategy scoring.",
          ]
        : []),
    ],
    videoRescoutCount: row.videoRescoutCount,
    videoReviewIds: row.videoReviewIds,
  }));

  const provenance = [...built.flatMap((row) => row.provenance), ...conflictProvenance];
  let worstOpponentFoul: "low" | "medium" | "high" | "unknown" = "unknown";
  for (const op of operations) {
    const rate = op.foulRate ?? 0;
    const level = rate >= 1.5 ? "high" : rate >= 0.5 ? "medium" : rate > 0 ? "low" : "unknown";
    if (level === "high") worstOpponentFoul = "high";
    else if (level === "medium" && worstOpponentFoul !== "high") worstOpponentFoul = "medium";
    else if (level === "low" && worstOpponentFoul === "unknown") worstOpponentFoul = "low";
  }
  return { operations, opponentFoulRisk: worstOpponentFoul, provenance };
}

function setupPayload(
  access: ReferenceAccessInfo,
  fields: Omit<
    Extract<StrategyView, { status: "setup_required" | "empty" }>,
    "tbaConfigured" | "tbaAccess" | "referenceAccess" | "gameRules" | "engine" | "productVersion"
  > &
    Partial<Pick<Extract<StrategyView, { status: "setup_required" | "empty" }>, "engine" | "productVersion">>,
  gameRules?: StrategyGameRulesContext,
): Extract<StrategyView, { status: "setup_required" | "empty" }> {
  return {
    ...fields,
    tbaConfigured: access.tbaConfigured,
    tbaAccess: tbaSlice(access),
    referenceAccess: access,
    ...(gameRules ? { gameRules } : {}),
  };
}

export async function computeStrategyView(
  client: PoolClient,
  input: {
    userId: string;
    requestedOrg: string | null;
    matchKey?: string | null;
  },
): Promise<StrategyView> {
  const membership = await client.query<{
    orgId: string;
    teamNumber: number | null;
    role: string;
    eventKey: string | null;
    eventName: string | null;
    eventYear: number | null;
  }>(
    `SELECT m.org_id AS "orgId", o.team_number AS "teamNumber", m.role,
            c.active_event_key AS "eventKey", e.name AS "eventName", e.year AS "eventYear"
     FROM memberships m
     JOIN organizations o ON o.id = m.org_id
     LEFT JOIN org_active_context c ON c.org_id = o.id
     LEFT JOIN events_ref e ON e.event_key = c.active_event_key
     WHERE m.user_id = $1
       AND ($2::uuid IS NULL OR m.org_id = $2::uuid)
     ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, o.team_number
     LIMIT 1`,
    [input.userId, input.requestedOrg],
  );

  const row = membership.rows[0];
  const access = await resolveReferenceAccess(client, row?.orgId ?? null);
  const dataHref = row?.orgId ? `/team/data?orgId=${encodeURIComponent(row.orgId)}` : "/team/data";
  const seasonYear = resolveActiveSeasonYear({
    seasonYear: row?.eventYear,
    activeEventKey: row?.eventKey,
  });
  const gameRules = row?.orgId ? await loadSeasonGameRules(client, row.orgId, seasonYear) : undefined;

  let planCode = "free";
  if (row?.orgId) {
    const entitlement = await client.query<{ planCode: string | null }>(
      `SELECT plan_code AS "planCode" FROM org_entitlements WHERE org_id = $1::uuid LIMIT 1`,
      [row.orgId],
    );
    planCode = entitlement.rows[0]?.planCode?.trim().toLowerCase() || "free";
  }
  const enginePolicy = selectStrategyEngine(planCode);
  const engine = toEngineSummary(enginePolicy, planCode);

  const baseSteps = [
    {
      id: "workspace",
      label: "Choose your team",
      detail: "Pick which FRC team you are working as.",
      href: "/workspace",
      done: Boolean(row?.orgId),
    },
    {
      id: "event",
            label: "Set active event",
      detail: "Set the active competition context",
      href: "/workspace",
      done: Boolean(row?.eventKey),
    },
    {
      id: "tba",
      label: "Sync Team Data",
      detail: access.platformEnvKey
        ? "A Team Data key is set — rankings can sync"
        : access.credentialAvailable
          ? "A Team Data key is saved — tap Sync under Team → Data"
          : access.cacheHasSync
            ? "Saved rankings from an earlier sync"
            : "Connect Team Data, then sync",
      href: dataHref,
      done: access.tbaConfigured,
    },
    {
      id: "statbotics",
      label: "Sync ratings",
      detail: access.statbotics.cacheHasMetrics
        ? `${access.statbotics.eventMetricRows} event + ${access.statbotics.yearMetricRows} year rating rows saved`
        : "No ratings saved yet — tap Sync under Team → Data. Strategy can still use cached official-record numbers when they exist.",
      href: dataHref,
      done: access.statbotics.cacheHasMetrics,
    },
  ];

  if (!row?.orgId) {
    return setupPayload(access, {
      status: "setup_required",
      message: "Choose your team before running win/loss strategy.",
      steps: baseSteps,
      orgId: null,
      eventKey: null,
      eventName: null,
      teamNumber: null,
      engine,
      productVersion: VANTAGE_PRODUCT_VERSION,
    });
  }

  if (!row.eventKey || !row.teamNumber) {
    return setupPayload(
      access,
      {
        status: "setup_required",
        message: "Set your active event and team number to load a match schedule.",
        steps: baseSteps,
        orgId: row.orgId,
        eventKey: row.eventKey,
        eventName: row.eventName,
        teamNumber: row.teamNumber,
        actorRole: row.role,
        engine,
        productVersion: VANTAGE_PRODUCT_VERSION,
      },
      gameRules,
    );
  }

  const teamKey = `frc${row.teamNumber}`;
  const match = await client.query<{
    matchKey: string;
    compLevel: string;
    matchNumber: number;
    year: number | null;
    redAlliance: unknown;
    blueAlliance: unknown;
  }>(
    input.matchKey
      ? `SELECT m.match_key AS "matchKey", m.comp_level AS "compLevel", m.match_number AS "matchNumber",
                e.year, m.red_alliance AS "redAlliance", m.blue_alliance AS "blueAlliance"
         FROM matches_ref m
         JOIN events_ref e ON e.event_key = m.event_key
         WHERE m.event_key = $1 AND m.match_key = $2
         LIMIT 1`
      : `SELECT m.match_key AS "matchKey", m.comp_level AS "compLevel", m.match_number AS "matchNumber",
                e.year, m.red_alliance AS "redAlliance", m.blue_alliance AS "blueAlliance"
         FROM matches_ref m
         JOIN events_ref e ON e.event_key = m.event_key
         ${CACHED_MATCH_LINEUP_SQL}
         WHERE m.event_key = $1
           AND lower($2::text)=ANY(lineup.red || lineup.blue)
           -- The same "next match" as Home, My Day and the pit TV: the first of ours still
           -- ahead. A six-hour window here opened Strategy on a match scored hours ago.
           AND ${matchStillAheadSql("m")}
         ORDER BY COALESCE(m.actual_time, m.predicted_time, m.event_time)
         LIMIT 1`,
    input.matchKey ? [row.eventKey, input.matchKey] : [row.eventKey, teamKey],
  );

  const upcoming = match.rows[0];
  if (!upcoming) {
    const message = !access.tbaConfigured
      ? EMPTY_PREDICTION_NO_SCHEDULE_SETUP_COPY
      : EMPTY_PREDICTION_NO_SCHEDULE_COPY;
    // Nothing ahead: name the last match we played so the tab can offer to review it.
    const last = input.matchKey
      ? null
      : (
          await client.query<{ matchKey: string; compLevel: string; matchNumber: number }>(
            `SELECT m.match_key AS "matchKey", m.comp_level AS "compLevel", m.match_number AS "matchNumber"
             FROM matches_ref m
             ${CACHED_MATCH_LINEUP_SQL}
             WHERE m.event_key = $1
               AND lower($2::text)=ANY(lineup.red || lineup.blue)
             ORDER BY COALESCE(m.actual_time, m.predicted_time, m.event_time) DESC NULLS LAST, m.match_number DESC
             LIMIT 1`,
            [row.eventKey, teamKey],
          )
        ).rows[0] ?? null;
    return setupPayload(access, {
      status: access.tbaConfigured ? "empty" : "setup_required",
      message,
      steps: baseSteps.map((step) =>
        step.id === "tba" || step.id === "statbotics"
          ? step
          : { ...step, done: step.id === "workspace" || step.id === "event" ? true : step.done },
      ),
      orgId: row.orgId,
      eventKey: row.eventKey,
      eventName: row.eventName,
      teamNumber: row.teamNumber,
      actorRole: row.role,
      lastMatch: last,
      engine,
      productVersion: VANTAGE_PRODUCT_VERSION,
    }, gameRules);
  }

  const red = scheduledTeamKeys(upcoming.redAlliance);
  const blue = scheduledTeamKeys(upcoming.blueAlliance);
  const allTeams = [...new Set([...red, ...blue])];
  if (red.length < 1 || blue.length < 1) {
    return setupPayload(access, {
      status: "empty",
      message: "Match alliances are incomplete in the synced schedule. Wait for a sync or pick another match.",
      steps: baseSteps,
      orgId: row.orgId,
      eventKey: row.eventKey,
      eventName: row.eventName,
      teamNumber: row.teamNumber,
      actorRole: row.role,
      engine,
      productVersion: VANTAGE_PRODUCT_VERSION,
    }, gameRules);
  }

  const year = upcoming.year ?? new Date().getFullYear();
  const metricsResult = await client.query<{
    teamKey: string;
    epaTotal: number | null;
    epaAuto: number | null;
    epaEndgame: number | null;
    source: string;
    syncedAt: string | null;
    matchesHint: number | null;
    wins: number | null;
    losses: number | null;
    ties: number | null;
    rank: number | null;
  }>(
    `SELECT DISTINCT ON (team_key)
        team_key AS "teamKey",
        epa_total AS "epaTotal",
        epa_auto AS "epaAuto",
        epa_endgame AS "epaEndgame",
        source,
        synced_at::text AS "syncedAt",
        NULLIF((source_payload->>'matches')::int, 0) AS "matchesHint",
        wins, losses, ties, rank
     FROM team_event_metrics
     WHERE event_key = $1 AND team_key = ANY($2::text[])
     ORDER BY team_key,
       CASE source WHEN 'statbotics' THEN 0 WHEN 'tba' THEN 1 ELSE 2 END,
       synced_at DESC NULLS LAST`,
    [row.eventKey, allTeams],
  );

  const metricRows: EventMetricRow[] = metricsResult.rows.map((metric) => ({
    teamKey: metric.teamKey,
    year,
    eventKey: row.eventKey!,
    source: metric.source,
    epaTotal: metric.epaTotal,
    epaAuto: metric.epaAuto,
    epaEndgame: metric.epaEndgame,
    wins: metric.wins,
    losses: metric.losses,
    ties: metric.ties,
    rank: metric.rank,
    matches: metric.matchesHint,
    syncedAt: metric.syncedAt,
  }));

  // What each robot has scored at this event, from the played quals. A robot Statbotics has not
  // rated is rated by that instead of being left out: without it, an event with no Statbotics
  // numbers (every event in production today) had no prediction at all.
  const eventScoring = await loadEventScoring(client, row.eventKey);
  const hasEpa = new Set(metricRows.filter((metric) => metric.epaTotal != null).map((metric) => metric.teamKey));
  for (const robot of eventScoring.opr) {
    if (hasEpa.has(robot.teamKey) || !allTeams.includes(robot.teamKey)) continue;
    // Replace the robot's TBA row (OPR stored, EPA null) rather than adding a second row behind
    // it: the matchup brief reads a robot's first row, so the rating the prediction used has to
    // be the row it finds. Its record and rank come along.
    const at = metricRows.findIndex((metric) => metric.teamKey === robot.teamKey);
    const previous = at >= 0 ? metricRows[at] : undefined;
    const fromOpr: EventMetricRow = {
      teamKey: robot.teamKey,
      year,
      eventKey: row.eventKey!,
      source: "event-opr",
      epaTotal: robot.total,
      epaAuto: robot.auto,
      epaEndgame: robot.endgame,
      wins: previous?.wins ?? null,
      losses: previous?.losses ?? null,
      ties: previous?.ties ?? null,
      rank: previous?.rank ?? null,
      // How many quals the OPR rests on; the TBA record would count the same matches.
      matches: robot.matches,
      syncedAt: previous?.syncedAt ?? null,
    };
    if (at >= 0) metricRows[at] = fromOpr;
    else metricRows.push(fromOpr);
  }

  // Season-long year ratings for up to ten seasons — prefer Statbotics when both sources exist.
  // Older seasons count for little (season-weight.ts) and are read on this season's scale.
  const yearMetricsResult = await client.query<{
    teamKey: string;
    year: number;
    epaTotal: number | null;
    epaAuto: number | null;
    epaEndgame: number | null;
    source: string;
    syncedAt: string | null;
    matchesHint: number | null;
  }>(
    `SELECT DISTINCT ON (team_key, year)
        team_key AS "teamKey",
        year,
        epa_total AS "epaTotal",
        epa_auto AS "epaAuto",
        epa_endgame AS "epaEndgame",
        source,
        synced_at::text AS "syncedAt",
        NULLIF((source_payload->>'matches')::int, 0) AS "matchesHint"
     FROM team_year_metrics
     WHERE team_key = ANY($1::text[])
       AND year BETWEEN $2 AND $3
     ORDER BY team_key, year,
       CASE source WHEN 'statbotics' THEN 0 WHEN 'tba' THEN 1 ELSE 2 END,
       synced_at DESC NULLS LAST`,
    [allTeams, year - (MAX_SEASONS_COUNTED - 1), year],
  );
  const seasonScales = await loadSeasonScales(client, year);

  const yearMetricRows: YearMetricRow[] = yearMetricsResult.rows.map((metric) => ({
    teamKey: metric.teamKey,
    year: metric.year,
    source: metric.source,
    epaTotal: metric.epaTotal,
    epaAuto: metric.epaAuto,
    epaEndgame: metric.epaEndgame,
    matches: metric.matchesHint,
    syncedAt: metric.syncedAt,
  }));

  const seasons = fuseSeasonSignals({
    eventMetrics: metricRows,
    yearMetrics: yearMetricRows,
  });

  // `seasons` holds one signal per team per year, so a count says nothing about coverage: two
  // veterans with two seasons each would pass while four robots with no rating are scored as 0.
  // Every robot in the match needs a rating before a win chance is shown.
  const ratedTeams = new Set(seasons.map((signal) => signal.teamKey));
  // A match plan can use measured placement evidence even without ratings for a win forecast.
  // This is descriptive context, never a new scoring coefficient.
  const placements = await loadPlacementEvidence(client, { orgId: row.orgId, eventKey: row.eventKey, teamKeys: allTeams, excludeMatch: upcoming.matchKey });
  const ourRobots = red.includes(teamKey) ? red : blue.includes(teamKey) ? blue : [];
  if (allTeams.some((key) => !ratedTeams.has(key))) {
    const hasAnyReference =
      access.tbaConfigured || access.cacheHasSync || access.statbotics.cacheHasMetrics;
    return setupPayload(access, {
      status: hasAnyReference ? "empty" : "setup_required",
      message: hasAnyReference
        ? access.statbotics.cacheHasMetrics
          ? EMPTY_PREDICTION_COPY
          : EMPTY_PREDICTION_NO_RATINGS_COPY
        : EMPTY_PREDICTION_SETUP_COPY,
      placements,
      placementBriefing: placementBriefing(placements, ourRobots.filter(key => key !== teamKey)),
      steps: baseSteps,
      orgId: row.orgId,
      eventKey: row.eventKey,
      eventName: row.eventName,
      teamNumber: row.teamNumber,
      engine,
      productVersion: VANTAGE_PRODUCT_VERSION,
    }, gameRules);
  }

  const ourAlliance: Alliance = red.includes(teamKey) ? "red" : "blue";
  const opponentKeys = ourAlliance === "red" ? blue : red;
  const { operations, provenance: scoutProvenance } = await loadScoutOperations(
    client,
    row.orgId,
    row.eventKey,
    allTeams,
    upcoming.matchKey,
  );

  const opponentOps = operations.filter((op) => opponentKeys.includes(op.teamKey));
  // Opponents only (loadScoutOperations' worst case also covers our own partners), and only
  // measured rates: an unscouted robot is not a robot that never fouls.
  const rates = opponentOps.flatMap((op) => (op.foulRate == null ? [] : [op.foulRate]));
  let foulForPlaybook: "low" | "medium" | "high" | "unknown" = "unknown";
  if (rates.length) {
    const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
    foulForPlaybook =
      avg >= 1.5 ? "high" : avg >= 0.5 ? "medium" : rates.some((r) => r > 0) ? "low" : "unknown";
  }

  const matchHistory = await client.query<{
    matchKey: string;
    winningAlliance: string | null;
    redAlliance: unknown;
    blueAlliance: unknown;
  }>(
    `SELECT m.match_key AS "matchKey",
            m.winning_alliance AS "winningAlliance",
            m.red_alliance AS "redAlliance",
            m.blue_alliance AS "blueAlliance"
     FROM matches_ref m
     ${CACHED_MATCH_LINEUP_SQL}
     WHERE m.event_key = $1
       AND m.winning_alliance IN ('red', 'blue')
       AND m.match_key <> $2
       AND (lineup.red || lineup.blue) && $3::text[]
     ORDER BY COALESCE(m.actual_time, m.post_result_time, m.event_time) DESC NULLS LAST
     LIMIT 24`,
    [row.eventKey, upcoming.matchKey, allTeams.map(key => key.toLowerCase())],
  );

  const matchResults: MatchResultFact[] = matchHistory.rows.map((matchRow) => {
    const redKeys = scheduledTeamKeys(matchRow.redAlliance);
    const blueKeys = scheduledTeamKeys(matchRow.blueAlliance);
    const redScore =
      matchRow.redAlliance && typeof matchRow.redAlliance === "object"
        ? ((matchRow.redAlliance as { score?: number | null }).score ?? null)
        : null;
    const blueScore =
      matchRow.blueAlliance && typeof matchRow.blueAlliance === "object"
        ? ((matchRow.blueAlliance as { score?: number | null }).score ?? null)
        : null;
    return {
      matchKey: matchRow.matchKey,
      eventKey: row.eventKey!,
      winningAlliance:
        matchRow.winningAlliance === "red" || matchRow.winningAlliance === "blue"
          ? matchRow.winningAlliance
          : null,
      red: redKeys,
      blue: blueKeys,
      redScore,
      blueScore,
    };
  });

  // Small-sample correction needs a field, and the field is the event — not the
  // six robots in this match. A rookie who drew two strong alliances tops the
  // rankings on Friday morning, and without this every pick list built that
  // morning inherits the mistake.
  const fieldResult = await client.query<{ teamKey: string; epaTotal: number | null; matches: number | null }>(
    `SELECT DISTINCT ON (team_key)
        team_key AS "teamKey",
        epa_total AS "epaTotal",
        NULLIF((source_payload->>'matches')::int, 0) AS matches
     FROM team_event_metrics
     WHERE event_key = $1
     ORDER BY team_key,
       CASE source WHEN 'statbotics' THEN 0 WHEN 'tba' THEN 1 ELSE 2 END,
       synced_at DESC NULLS LAST`,
    [row.eventKey],
  );
  const fieldSamples = fieldResult.rows
    .filter((metric) => metric.epaTotal != null && Number(metric.matches ?? 0) > 0)
    .map((metric) => ({
      teamKey: metric.teamKey,
      rating: Number(metric.epaTotal),
      matches: Number(metric.matches),
    }));
  const fieldMiddle = fieldCentre(fieldSamples.map((sample) => sample.rating));
  // Below a real field there is nothing to regress toward, and shrinking a
  // handful of teams toward their own average only makes them look alike.
  const shrink =
    fieldMiddle != null && fieldSamples.length >= MIN_FIELD_SIZE
      ? { centre: fieldMiddle, k: shrinkageConstant(fieldSamples).k }
      : undefined;

  const predictionInput = {
    matchKey: upcoming.matchKey,
    currentYear: year,
    eventLabel: row.eventName ?? row.eventKey,
    red,
    blue,
    seasons,
    operations,
    matchResults,
    engineId: enginePolicy.engineId,
    shrink,
    seasonScales,
    eventScoringLevel: eventScoring.averageAllianceScore,
  };

  const prediction = predictMatch(predictionInput);
  const allianceBreakdown = buildAllianceWinBreakdown(predictionInput);

  let playbook: StrategyPlaybookView = buildStrategyPlaybook({
    prediction,
    ourAlliance,
    opponentFoulRisk: foulForPlaybook,
  });

  const leverTeamKey = `frc${row.teamNumber}`;
  // What the drive team could actually change. Derived from the same ratings the
  // prediction above used, so the advice and the number can never disagree.
  const ourSide = ourAlliance === "red" ? allianceBreakdown.red : allianceBreakdown.blue;
  const theirSide = ourAlliance === "red" ? allianceBreakdown.blue : allianceBreakdown.red;
  const levers = winLevers({
    teamKey: leverTeamKey,
    currentYear: year,
    seasons,
    operational: operations.find((op) => op.teamKey === leverTeamKey),
    partnerRating: ourSide
      .filter((contribution) => contribution.teamKey !== leverTeamKey)
      .reduce((total, contribution) => total + contribution.rating, 0),
    opponents: theirSide.map((contribution) => ({
      teamKey: contribution.teamKey,
      rating: contribution.rating,
    })),
    engineId: enginePolicy.engineId,
    seasonScales,
  });

  // This match's plan from its own levers and scouting; the engine's fixed lines become tips.
  const specificPlan = matchSpecificPlan({
    levers,
    placements: ourRobots.length ? placements : [],
    ourTeamKey: leverTeamKey,
    partners: ourSide.map((contribution) => contribution.teamKey).filter((teamKey) => teamKey !== leverTeamKey),
    opponents: theirSide.map((contribution) => contribution.teamKey),
    operations,
    ourRatings: ourSide.map((contribution) => ({ teamKey: contribution.teamKey, rating: contribution.rating })),
  });
  if (specificPlan.length) {
    playbook = { ...playbook, priorities: specificPlan, generalTips: playbook.priorities };
  }

  const matchup = buildAllianceMatchup({
    red,
    blue,
    metrics: metricRows,
    operations,
  });

  const tendencies = opponentTendencies({
    opponentKeys,
    metrics: metricRows,
    operations,
  });

  const pickLists = await client.query<{
    teamKey: string;
    listName: string;
    rank: number;
    tier: string | null;
    notes: string | null;
  }>(
    `SELECT e.team_key AS "teamKey", l.name AS "listName", e.rank, e.tier, e.notes
     FROM pick_list_entries e
     JOIN pick_lists l ON l.id = e.pick_list_id
     WHERE l.org_id = $1 AND l.event_key = $2 AND e.team_key = ANY($3::text[])
     ORDER BY e.rank, l.name`,
    [row.orgId, row.eventKey, allTeams],
  );

  const pickListHints = pickListHintsForAlliance(
    allTeams,
    pickLists.rows.map((entry) => ({
      teamKey: entry.teamKey,
      listName: entry.listName,
      rank: entry.rank,
      tier: entry.tier,
      notes: entry.notes,
    })),
  );

  const sources = [
    ...metricsResult.rows
      .filter((metric) => metric.epaTotal != null)
      .map((metric) => ({
        source: metric.source,
        syncedAt: metric.syncedAt,
        teamKey: metric.teamKey,
      })),
    ...yearMetricsResult.rows
      .filter((metric) => metric.epaTotal != null)
      .map((metric) => ({
        source: metric.source,
        syncedAt: metric.syncedAt,
        teamKey: metric.teamKey,
      })),
  ];

  const features = {
    red,
    blue,
    ourAlliance,
    eventKey: row.eventKey,
    engineId: enginePolicy.engineId,
    engineTier: enginePolicy.tier,
    planCode,
    scoutSample: operations.reduce((sum, op) => sum + op.scoutSample, 0),
    scoutEntryIds: [...new Set(operations.flatMap((op) => op.scoutEntryIds ?? []))].slice(0, 48),
    scoutProvenanceSummary: formatScoutProvenance(scoutProvenance, 10),
    qualityNotes: operations.flatMap((op) => op.qualityNotes ?? []).slice(0, 8),
    sources: [...new Set(sources.map((item) => item.source))],
    yearSignalCount: yearMetricRows.filter((metric) => metric.epaTotal != null).length,
    eventSignalCount: metricRows.filter((metric) => metric.epaTotal != null).length,
    productVersion: VANTAGE_PRODUCT_VERSION,
  };

  const scoredAt = new Date().toISOString();
  // Stored for the team (briefing, pit TV, Home) when the viewer may write predictions. A scout
  // may not (RLS), and the whole view failed for them with "Choose your team": the strategy is
  // still computed and shown, only not saved.
  await withSavepoint(
    client,
    async () => {
      const saved = await client.query(
        `INSERT INTO predictions (
           org_id, match_key, model_version, p_red, p_blue,
           confidence_low, confidence_high, effective_sample_size,
           key_factors, features, caveats, created_by, scored_at
         ) SELECT $1::uuid, $2::text, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb, $12, $13::timestamptz
           FROM matches_ref m WHERE m.match_key=$2::text AND NOT m.placeholder AND m.actual_time IS NULL AND m.post_result_time IS NULL
           AND m.winning_alliance IS NULL AND coalesce((m.red_alliance->>'score')::int,-1)<0 AND coalesce((m.blue_alliance->>'score')::int,-1)<0
         ON CONFLICT (org_id, match_key, model_version) DO UPDATE SET
           p_red = EXCLUDED.p_red,
           p_blue = EXCLUDED.p_blue,
           confidence_low = EXCLUDED.confidence_low,
           confidence_high = EXCLUDED.confidence_high,
           effective_sample_size = EXCLUDED.effective_sample_size,
           key_factors = EXCLUDED.key_factors,
           features = EXCLUDED.features,
           caveats = EXCLUDED.caveats,
           scored_at = EXCLUDED.scored_at`,
        [
          row.orgId,
          upcoming.matchKey,
          prediction.modelVersion,
          prediction.pRed,
          prediction.pBlue,
          prediction.confidenceLow,
          prediction.confidenceHigh,
          prediction.effectiveSampleSize,
          JSON.stringify(prediction.keyFactors),
          JSON.stringify(features),
          JSON.stringify(prediction.caveats),
          input.userId,
          scoredAt,
        ],
      );

      if (!saved.rowCount) return; // Reading a finished match cannot overwrite its original call or plan.
      const predictionId = await client.query<{ id: string }>(
        `SELECT id FROM predictions WHERE org_id = $1 AND match_key = $2 AND model_version = $3`,
        [row.orgId, upcoming.matchKey, prediction.modelVersion],
      );

      await client.query(`DELETE FROM match_strategies WHERE org_id = $1 AND match_key = $2`, [
        row.orgId,
        upcoming.matchKey,
      ]);
      if (predictionId.rows[0]?.id) {
        await client.query(
          `INSERT INTO match_strategies (
             org_id, match_key, prediction_id, alliance, plan, created_by
           ) VALUES ($1, $2, $3::uuid, $4, $5::jsonb, $6)`,
          [
            row.orgId,
            upcoming.matchKey,
            predictionId.rows[0].id,
            ourAlliance,
            JSON.stringify({
              playbook,
              placements,
              matchup: matchup.considerations,
              tendencies,
              scoutProvenance: scoutProvenance.slice(0, 80),
              operations: operations.map((op) => ({
                teamKey: op.teamKey,
                scoutSample: op.scoutSample,
                reliability: op.reliability,
                foulRate: op.foulRate,
                qualityWeight: op.qualityWeight,
                autoCapability: op.autoCapability,
                teleopCapability: op.teleopCapability,
                endgameCapability: op.endgameCapability,
                defenseLikely: op.defenseLikely,
                pitNotes: op.pitNotes,
                scoutEntryIds: op.scoutEntryIds,
                qualityNotes: op.qualityNotes,
              })),
            }),
            input.userId,
          ],
        );
      }
    },
    undefined,
  );

  // Deploys may briefly run before the cross-feature graph migration lands, so
  // this read is optional — under a savepoint, because the plain catch aborted
  // the transaction and took Private Edge and everything after it down too.
  const engineeringContext: StrategyEngineeringContext[] = await withSavepoint(
    client,
    async () =>
      (
        await client.query<StrategyEngineeringContext>(
        `SELECT j.id AS "jobId",j.title,j.status,j.platform,
                COALESCE(j.brief->'requirements','[]'::jsonb) AS requirements,
                COALESCE(j.brief->'constraints','[]'::jsonb) AS constraints,
                COALESCE(j.brief->'risks','[]'::jsonb) AS risks,
                CASE WHEN a.id IS NULL THEN NULL ELSE jsonb_build_object(
                  'id',a.id,'type',a.type,'title',a.title,'version',a.version
                ) END AS "latestArtifact",
                j.updated_at::text AS "updatedAt"
         FROM feature_context_links l
         JOIN cad_jobs j ON j.org_id=l.org_id AND j.id::text=l.target_id
           AND l.target_kind='cad_job'
         LEFT JOIN LATERAL (
           SELECT id,type,title,version FROM cad_artifacts
           WHERE org_id=j.org_id AND job_id=j.id AND type<>'engineering_brief'
           ORDER BY created_at DESC LIMIT 1
         ) a ON true
         WHERE l.org_id=$1 AND l.source_kind='strategy_match' AND l.source_id=$2
         ORDER BY j.updated_at DESC LIMIT 6`,
          [row.orgId, upcoming.matchKey],
        )
      ).rows,
    [],
  );

  const ourTeamKey = `frc${row.teamNumber}`;
  const publicEpaByTeam = new Map(metricRows.map((metric) => [metric.teamKey, metric.epaTotal]));
  // Private Edge is the optional half of the strategy view. Savepointed so a
  // failure there costs the Edge panel and not the whole match strategy screen —
  // the bare catch left the transaction aborted, and everything the caller read
  // afterwards came back empty on a competition day.
  const privateEdge: PrivateEdgeView | undefined = await withSavepoint(
    client,
    () =>
      computePrivateEdgeView(client, {
        orgId: row.orgId,
        eventKey: row.eventKey!,
        matchKey: upcoming.matchKey,
        ourTeamKey,
        ourAlliance,
        red,
        blue,
        operations,
        publicEpaByTeam,
      }),
    undefined,
  );


  return {
    status: "live",
    orgId: row.orgId,
    eventKey: row.eventKey,
    eventName: row.eventName,
    teamNumber: row.teamNumber,
    tbaConfigured: access.tbaConfigured,
    tbaAccess: tbaSlice(access),
    referenceAccess: access,
    matchKey: upcoming.matchKey,
    compLevel: upcoming.compLevel,
    matchNumber: upcoming.matchNumber,
    ourAlliance,
    red,
    blue,
    prediction,
    allianceBreakdown,
    levers,
    placements,
    playbook,
    matchup,
    tendencies,
    pickListHints,
    teamTrends: Object.fromEntries(
      allTeams.map((teamKey) => {
        const trend = teamTrend(
          yearMetricRows
            .filter((metric) => metric.teamKey === teamKey && metric.epaTotal != null)
            .map((metric) => ({ year: metric.year, epa: Number(metric.epaTotal), matches: metric.matches })),
          seasonScales,
          year,
          `Team ${teamKey.replace(/^frc/, "")}`,
        );
        return [teamKey, { direction: trend.direction, lines: trend.lines }];
      }),
    ),
    scoutProvenance: scoutProvenance.slice(0, 80),
    operations,
    engineeringContext,
    gameRules: gameRules!,
    privateEdge,
    sources,
    computedAt: scoredAt,
    engine,
    productVersion: VANTAGE_PRODUCT_VERSION,
  };
}

import { dbAdmin } from "@vantage/db/admin";
import {
  eventsRef,
  orgActiveContext,
  seasonWindows,
  syncCursors,
  teamEventMetrics,
  teamsRef,
  teamYearMetrics,
  matchesRef,
} from "@vantage/db/schema";
import { and, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import type {
  EventRecord,
  GlobalReferenceStore,
  MatchRecord,
  SeasonWindowRecord,
  SyncCursor,
  SyncSource,
  TeamEventMetricRecord,
  TeamRecord,
  TeamYearMetricRecord,
} from "./types";

const writeChunks = async <T>(
  records: T[],
  write: (chunk: T[]) => Promise<unknown>,
) => {
  for (let offset = 0; offset < records.length; offset += 250) {
    await write(records.slice(offset, offset + 250));
  }
};

export class AdminGlobalReferenceStore implements GlobalReferenceStore {
  /** Existing sync only: no extra TBA requests. Bound work to the next six matches per event. */
  async recordUpcomingScores<T>(events: readonly string[], predict: (feed:T) => {
    model:string; red:number; blue:number; pRed:number; evidence:unknown; signature:string;
  } | null) {
    for (const event of new Set(events)) {
      await dbAdmin.execute(sql`INSERT INTO reference_score_feedback(event_key,captured_at,summary)
        SELECT e.event_key,now(),score_feedback_for_event(e.event_key) FROM events_ref e
        WHERE e.event_key=${event} AND EXISTS(SELECT 1 FROM matches_ref m WHERE m.event_key=e.event_key AND NOT m.placeholder AND match_still_ahead(m))
          AND NOT EXISTS(SELECT 1 FROM reference_score_feedback f WHERE f.event_key=e.event_key AND f.captured_at>now()-interval '5 minutes')
        ON CONFLICT(event_key) DO UPDATE SET captured_at=excluded.captured_at,summary=excluded.summary
        WHERE reference_score_feedback.captured_at<excluded.captured_at`);
      const read = await dbAdmin.execute(sql`SELECT m.match_key,calibrated_match_inputs(m.match_key) AS feed
        FROM matches_ref m WHERE m.event_key=${event} AND NOT m.placeholder AND match_still_ahead(m)
        AND coalesce((m.red_alliance->>'score')::int,-1)<0 AND coalesce((m.blue_alliance->>'score')::int,-1)<0
        ORDER BY coalesce(m.predicted_time,m.event_time),m.match_key LIMIT 6`);
      for (const row of read.rows) {
        const call = row.feed ? predict(row.feed as T) : null;
        if (!call) continue;
        await dbAdmin.execute(sql`INSERT INTO reference_score_calls(match_key,model,red,blue,p_red,evidence,signature)
          SELECT m.match_key,${call.model},${call.red},${call.blue},${call.pRed},${JSON.stringify(call.evidence)}::jsonb,${call.signature}
          FROM matches_ref m WHERE m.match_key=${row.match_key} AND NOT m.placeholder AND match_still_ahead(m)
          AND coalesce((m.red_alliance->>'score')::int,-1)<0 AND coalesce((m.blue_alliance->>'score')::int,-1)<0
          ON CONFLICT DO NOTHING`);
      }
    }
  }
  async getCursor(
    source: SyncSource,
    resource: string,
  ): Promise<SyncCursor | null> {
    const [row] = await dbAdmin
      .select()
      .from(syncCursors)
      .where(
        and(eq(syncCursors.source, source), eq(syncCursors.resource, resource)),
      )
      .limit(1);
    return row ? { ...row, source: row.source as SyncSource } : null;
  }

  async saveCursor(cursor: SyncCursor): Promise<void> {
    await dbAdmin
      .insert(syncCursors)
      .values(cursor)
      .onConflictDoUpdate({
        target: [syncCursors.source, syncCursors.resource],
        set: {
          etag: cursor.etag,
          lastModified: cursor.lastModified,
          cursor: cursor.cursor,
          lastStatus: cursor.lastStatus,
          lastError: cursor.lastError,
          syncedAt: cursor.syncedAt,
          updatedAt: cursor.updatedAt,
        },
      });
  }

  /**
   * Cross-instance single flight for on-demand refreshes. Atomically takes a claim on
   * `resource` unless someone took it within `windowMs`; true means "you fetch". Every
   * serverless instance sees the same row, so a busy event's page views cost one upstream
   * refresh per window instead of one per instance — and a refresh that failed still holds
   * the window, so a TBA outage is not retried on every page view.
   */
  async claimRefresh(resource: string, windowMs: number, now = new Date()): Promise<boolean> {
    const cutoff = new Date(now.getTime() - windowMs);
    const rows = await dbAdmin
      .insert(syncCursors)
      .values({ source: "vantage", resource, syncedAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: [syncCursors.source, syncCursors.resource],
        set: { syncedAt: now, updatedAt: now },
        setWhere: sql`${syncCursors.syncedAt} IS NULL OR ${syncCursors.syncedAt} < ${cutoff}`,
      })
      .returning({ resource: syncCursors.resource });
    return rows.length > 0;
  }

  async listEventKeys(year: number): Promise<string[]> {
    const rows = await dbAdmin
      .select({ eventKey: eventsRef.eventKey })
      .from(eventsRef)
      .where(eq(eventsRef.year, year));
    return rows.map((row) => row.eventKey);
  }

  async listActiveEventKeys(input: {
    at: Date;
    withinDays: number;
    year?: number;
  }): Promise<string[]> {
    const dayMs = 24 * 60 * 60 * 1000;
    const windowStart = new Date(input.at.getTime() - input.withinDays * dayMs)
      .toISOString()
      .slice(0, 10);
    const windowEnd = new Date(input.at.getTime() + input.withinDays * dayMs)
      .toISOString()
      .slice(0, 10);

    const dateFilter = and(
      isNotNull(eventsRef.startDate),
      isNotNull(eventsRef.endDate),
      lte(eventsRef.startDate, windowEnd),
      gte(eventsRef.endDate, windowStart),
    );
    const yearFilter =
      input.year !== undefined
        ? and(eq(eventsRef.year, input.year), dateFilter)
        : dateFilter;

    const dated = await dbAdmin
      .select({ eventKey: eventsRef.eventKey })
      .from(eventsRef)
      .where(yearFilter);

    const subscribed = await dbAdmin
      .select({ eventKey: orgActiveContext.activeEventKey })
      .from(orgActiveContext)
      .where(isNotNull(orgActiveContext.activeEventKey));

    return [
      ...new Set([
        ...dated.map((row) => row.eventKey),
        ...subscribed
          .map((row) => row.eventKey)
          .filter((key): key is string => Boolean(key)),
      ]),
    ];
  }

  async upsertTeams(records: TeamRecord[]): Promise<void> {
    await writeChunks(records, (chunk) =>
      dbAdmin
        .insert(teamsRef)
        .values(chunk)
        .onConflictDoUpdate({
          target: teamsRef.teamKey,
          set: {
            placeholder:false,
            teamNumber: sql`excluded.team_number`,
            nickname: sql`excluded.nickname`,
            name: sql`excluded.name`,
            city: sql`excluded.city`,
            stateProv: sql`excluded.state_prov`,
            country: sql`excluded.country`,
            postalCode: sql`excluded.postal_code`,
            rookieYear: sql`excluded.rookie_year`,
            website: sql`excluded.website`,
            syncedAt: sql`excluded.synced_at`,
          },
        }),
    );
  }

  async ensureTeams(records: TeamRecord[]): Promise<void> {
    await writeChunks(records, (chunk) =>
      dbAdmin.insert(teamsRef).values(chunk).onConflictDoNothing(),
    );
  }

  async upsertEvents(records: EventRecord[]): Promise<void> {
    await writeChunks(records, (chunk) =>
      dbAdmin
        .insert(eventsRef)
        .values(chunk)
        .onConflictDoUpdate({
          target: eventsRef.eventKey,
          set: {
            year: sql`excluded.year`,
            name: sql`excluded.name`,
            shortName: sql`excluded.short_name`,
            startDate: sql`excluded.start_date`,
            endDate: sql`excluded.end_date`,
            eventType: sql`excluded.event_type`,
            week: sql`excluded.week`,
            districtKey: sql`excluded.district_key`,
            city: sql`excluded.city`,
            stateProv: sql`excluded.state_prov`,
            country: sql`excluded.country`,
            address: sql`excluded.address`,
            postalCode: sql`excluded.postal_code`,
            timezone: sql`excluded.timezone`,
            website: sql`excluded.website`,
            parentEventKey: sql`excluded.parent_event_key`,
            webcasts: sql`excluded.webcasts`,
            syncedAt: sql`excluded.synced_at`,
          },
        }),
    );
  }

  async upsertMatches(records: MatchRecord[]): Promise<void> {
    await writeChunks(records, (chunk) =>
      dbAdmin
        .insert(matchesRef)
        .values(chunk)
        .onConflictDoUpdate({
          target: matchesRef.matchKey,
          set: {
            placeholder:false,
            eventKey: sql`excluded.event_key`,
            compLevel: sql`excluded.comp_level`,
            setNumber: sql`excluded.set_number`,
            matchNumber: sql`excluded.match_number`,
            redAlliance: sql`excluded.red_alliance`,
            blueAlliance: sql`excluded.blue_alliance`,
            winningAlliance: sql`excluded.winning_alliance`,
            eventTime: sql`excluded.event_time`,
            predictedTime: sql`excluded.predicted_time`,
            actualTime: sql`excluded.actual_time`,
            postResultTime: sql`excluded.post_result_time`,
            scoreBreakdown: sql`excluded.score_breakdown`,
            videos: sql`excluded.videos`,
            syncedAt: sql`excluded.synced_at`,
          },
        }),
    );
  }

  async upsertTeamEventMetrics(
    records: TeamEventMetricRecord[],
  ): Promise<void> {
    await writeChunks(records, (chunk) =>
      dbAdmin
        .insert(teamEventMetrics)
        .values(chunk)
        .onConflictDoUpdate({
          target: [
            teamEventMetrics.teamKey,
            teamEventMetrics.eventKey,
            teamEventMetrics.source,
          ],
          set: {
            epaTotal: sql`COALESCE(excluded.epa_total, ${teamEventMetrics.epaTotal})`,
            epaAuto: sql`COALESCE(excluded.epa_auto, ${teamEventMetrics.epaAuto})`,
            epaTeleop: sql`COALESCE(excluded.epa_teleop, ${teamEventMetrics.epaTeleop})`,
            epaEndgame: sql`COALESCE(excluded.epa_endgame, ${teamEventMetrics.epaEndgame})`,
            opr: sql`COALESCE(excluded.opr, ${teamEventMetrics.opr})`,
            dpr: sql`COALESCE(excluded.dpr, ${teamEventMetrics.dpr})`,
            ccwm: sql`COALESCE(excluded.ccwm, ${teamEventMetrics.ccwm})`,
            rank: sql`COALESCE(excluded.rank, ${teamEventMetrics.rank})`,
            wins: sql`COALESCE(excluded.wins, ${teamEventMetrics.wins})`,
            losses: sql`COALESCE(excluded.losses, ${teamEventMetrics.losses})`,
            ties: sql`COALESCE(excluded.ties, ${teamEventMetrics.ties})`,
            sourcePayload: sql`${teamEventMetrics.sourcePayload} || excluded.source_payload`,
            syncedAt: sql`excluded.synced_at`,
          },
        }),
    );
  }

  async upsertTeamYearMetrics(records: TeamYearMetricRecord[]): Promise<void> {
    await writeChunks(records, (chunk) =>
      dbAdmin
        .insert(teamYearMetrics)
        .values(chunk)
        .onConflictDoUpdate({
          target: [
            teamYearMetrics.teamKey,
            teamYearMetrics.year,
            teamYearMetrics.source,
          ],
          set: {
            epaTotal: sql`excluded.epa_total`,
            epaAuto: sql`excluded.epa_auto`,
            epaTeleop: sql`excluded.epa_teleop`,
            epaEndgame: sql`excluded.epa_endgame`,
            sourcePayload: sql`excluded.source_payload`,
            syncedAt: sql`excluded.synced_at`,
          },
        }),
    );
  }

  async upsertSeasonWindows(records: SeasonWindowRecord[]): Promise<void> {
    await writeChunks(records, (chunk) =>
      dbAdmin
        .insert(seasonWindows)
        .values(chunk)
        .onConflictDoUpdate({
          target: seasonWindows.year,
          set: {
            searchStartDate: sql`excluded.search_start_date`,
            searchEndDate: sql`excluded.search_end_date`,
            isActive: sql`excluded.is_active`,
          },
        }),
    );
  }
}

export const globalReferenceAdminStore = new AdminGlobalReferenceStore();

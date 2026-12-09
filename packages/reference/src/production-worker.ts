import {
  listLiveFallbackOrgIds,
  NeonTbaCredentialStore,
  recordIngestSummary,
} from "./credential-store";
import { GlobalTbaCoordinator } from "./live-coordinator";
import { readPlatformTbaAuthKey } from "./platform-key";
import { globalReferenceAdminStore } from "./admin-store";
import { StatboticsClient } from "./statbotics-client";
import {
  createGlobalReferenceJobs,
  syncGlobalEventDirectory,
  syncTeamYearHistory,
  type GlobalReferenceWorkerOptions,
  type TbaGetter,
} from "./worker";
import { buildTeamDossier, type TeamDossierPayload } from "./team-dossier";
import type { EventDaySyncInput, SyncSummary } from "./types";

class CoordinatedTbaGetter implements TbaGetter {
  constructor(
    private readonly coordinator: GlobalTbaCoordinator,
    private readonly fallbackOrgIds: () => Promise<string[]>,
  ) {}

  async get<T>(
    resource: string,
    options: { etag?: string | null; lastModified?: string | null } = {},
  ) {
    return this.coordinator.get<T>(
      resource,
      options,
      await this.fallbackOrgIds(),
    );
  }
}

export function createProductionReferenceJobs(config: { preferOrgIds?: string[] } = {}) {
  const credentials = new NeonTbaCredentialStore();
  const coordinator = new GlobalTbaCoordinator(credentials, {
    baseUrl: process.env.TBA_API_BASE_URL,
  });
  const preferOrgIds = config.preferOrgIds ?? [];
  const tba: TbaGetter = new CoordinatedTbaGetter(coordinator, async () => {
    const fallback = await listLiveFallbackOrgIds();
    return [...new Set([...preferOrgIds, ...fallback])];
  });

  // Fail fast when neither env nor encrypted platform/org credentials can exist later.
  // Actual key resolution happens per-request inside the coordinator.
  if (!readPlatformTbaAuthKey()) {
    // Soft check: encrypted platform credential may still exist in Neon.
    // Defer hard failure to the first TBA call so sync routes can return a clear error.
  }

  const workerOptions: GlobalReferenceWorkerOptions = {
    store: globalReferenceAdminStore,
    tba,
    statbotics: new StatboticsClient({
      baseUrl: process.env.STATBOTICS_API_BASE_URL,
      userAgent: process.env.REFERENCE_INGEST_USER_AGENT,
      minimumIntervalMs: readPositiveInteger("STATBOTICS_MIN_INTERVAL_MS", 350),
      maximumAttempts: readPositiveInteger("STATBOTICS_MAX_ATTEMPTS", 4),
    }),
  };

  const jobs = createGlobalReferenceJobs(workerOptions);

  return {
    recordUpcomingScores: globalReferenceAdminStore.recordUpcomingScores.bind(globalReferenceAdminStore),
    eventDirectory: {
      async run(year: number): Promise<number | null> {
        const cursor = await globalReferenceAdminStore.getCursor("tba", `events/${year}`);
        if (cursor?.syncedAt && !cursor.lastError && Date.now() - cursor.syncedAt.getTime() < 6 * 60 * 60_000) return null;
        await assertTbaConfigured(credentials, preferOrgIds);
        if (!await globalReferenceAdminStore.claimRefresh(`event-directory:${year}`, 60_000)) throw new Error("An event refresh is already running or was just attempted. Try again in a minute; your saved events are still available.");
        return syncGlobalEventDirectory(workerOptions, year);
      },
    },
    /**
     * Cross-instance single flight for page-triggered refreshes (see
     * AdminGlobalReferenceStore.claimRefresh): true means this caller should fetch.
     */
    claimOnDemandRefresh(resource: string, windowMs: number): Promise<boolean> {
      return globalReferenceAdminStore.claimRefresh(resource, windowMs);
    },
    /**
     * One team's public dossier (TBA + Statbotics), through the same
     * coordinated, credential-rotating TBA path as the season sync — never a
     * bare fetch. Bounded to a handful of calls; see team-dossier.ts.
     */
    teamDossier: {
      async run(teamNumber: number): Promise<TeamDossierPayload> {
        await assertTbaConfigured(credentials, preferOrgIds);
        return buildTeamDossier({ teamNumber, tba, statbotics: workerOptions.statbotics });
      },
    },
    /** Past seasons' team ratings only (Statbotics), one year at a time; no TBA calls. */
    teamYearHistory: {
      async run(year: number): Promise<{ year: number; teams: number }> {
        if (!await globalReferenceAdminStore.claimRefresh(`team-year-history:${year}`, 60_000)) {
          throw new Error(`Season ${year} is already loading. Try again in a minute.`);
        }
        return syncTeamYearHistory(workerOptions, year);
      },
    },
    syncSeason: {
      id: jobs.syncSeason.id,
      async run(input: { year: number }): Promise<SyncSummary> {
        await assertTbaConfigured(credentials, preferOrgIds);
        const summary = await jobs.syncSeason.run(input);
        await recordIngestSummary({
          job: "reference.sync-season",
          ...summary,
          finishedAt: new Date().toISOString(),
        });
        return summary;
      },
    },
    syncEventDay: {
      id: jobs.syncEventDay.id,
      async run(input: EventDaySyncInput = {}): Promise<SyncSummary> {
        await assertTbaConfigured(credentials, preferOrgIds);
        const summary = await jobs.syncEventDay.run(input);
        await recordIngestSummary({
          job: "reference.sync-event-day",
          ...summary,
          finishedAt: new Date().toISOString(),
        });
        return summary;
      },
    },
  };
}

async function assertTbaConfigured(
  credentials: NeonTbaCredentialStore,
  preferOrgIds: string[] = [],
) {
  const platform = await credentials.platform();
  if (platform) return;
  const orgIds = [...new Set(preferOrgIds.filter(Boolean))];
  if (orgIds.length) {
    const fallbacks = await credentials.fallbackForOrgs(orgIds);
    if (fallbacks.length) return;
  }
  // This string is the whole answer a team gets when a dossier or a sync fails, so it says
  // what to do in the team's own words. It used to name server settings (env variable
  // names, the hosting dashboard), which teams never see and cannot change.
  throw new Error(
    "Match data isn't connected yet. An owner can connect it on Team → Data with a free Read API key " +
      "from The Blue Alliance (thebluealliance.com → Account → Read API Keys).",
  );
}

function readPositiveInteger(name: string, fallback: number): number {
  const value = process.env[name];
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
  return parsed;
}

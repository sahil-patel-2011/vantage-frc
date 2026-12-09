import type { CoverageGapStatus, CoverageSlotInput } from "@vantage/scouting/coverage";
import { hubHref } from "../nav/hubs";
import { withOrgHref } from "../nav/product-nav";
import { setupActionsFrom } from "../setup-actions";
import { scoutEventLabel } from "./scouting-related";
import { parseMatchKey } from "./assignment-range";

/** Soft-UI related surfaces for Lineup & Coverage (never DEMO %). */
export const LINEUP_RELATED_LINKS = [
  { id: "scouting", label: "Scouting", kind: "hub" as const, tab: "scouting" },
  { id: "strategy", label: "Strategy", kind: "hub" as const, tab: "strategy" },
  { id: "forms", label: "Scouting forms", kind: "hub" as const, tab: "forms" },
  { id: "coverage-live", label: "Scout Coverage Live", kind: "path" as const, path: "/scout-coverage-live" },
  { id: "command", label: "Event Day", kind: "hub" as const, tab: "command" },
] as const;

export type LineupRelatedId = (typeof LINEUP_RELATED_LINKS)[number]["id"];

export type LineupRelatedLink = {
  id: LineupRelatedId;
  label: string;
  href: string;
};

/** Focused Soft-UI strip — Scouting · Strategy · Form builder. */
export const LINEUP_RELATED_INCLUDE: LineupRelatedId[] = ["scouting", "strategy", "forms"];

/**
 * Soft-UI cross-links from Lineup & Coverage → Scouting / Strategy / Form builder.
 * Build with hubHref / withOrgHref — never broken JSX href templates.
 */
export function lineupRelatedLinks(
  orgId?: string | null,
  options?: { active?: LineupRelatedId; include?: LineupRelatedId[] },
): LineupRelatedLink[] {
  const include = options?.include ? new Set(options.include) : null;
  return LINEUP_RELATED_LINKS.filter((link) => {
    if (link.id === options?.active) return false;
    if (include && !include.has(link.id)) return false;
    return true;
  }).map((link) => {
    if (link.kind === "hub") {
      return { id: link.id, label: link.label, href: hubHref("/competition", link.tab, orgId) };
    }
    return { id: link.id, label: link.label, href: withOrgHref(link.path, orgId) };
  });
}

export type LineupShellKind = "loading" | "error" | "setup" | "empty" | "ready";

export type LineupNextAction = {
  id: string;
  label: string;
  detail: string;
  href: string;
  primary?: boolean;
};

export type LineupEmptyCopy = {
  kind: LineupShellKind;
  badge?: string;
  title: string;
  description: string;
};

/** Soft-UI setup steps — hubHref / withOrgHref only; never DEMO %. */
export type LineupSetupStep = {
  id: string;
  label: string;
  detail: string;
  href: string;
};

function lineupRelatedHrefs(orgId?: string | null): Set<string> {
  return new Set(
    lineupRelatedLinks(orgId, { include: [...LINEUP_RELATED_INCLUDE] }).map((link) => link.href),
  );
}

function dropRelatedStripDuplicates<T extends { href: string }>(
  orgId: string | null | undefined,
  items: T[],
): T[] {
  const related = lineupRelatedHrefs(orgId);
  return items.filter((item) => !related.has(item.href));
}

export function lineupSetupSteps(orgId?: string | null): LineupSetupStep[] {
  if (!orgId) {
    return [
      {
        id: "workspace",
        label: "Choose your team",
        detail: "Choose your team to open coverage.",
        href: "/workspace",
      },
    ];
  }
  return dropRelatedStripDuplicates(orgId, [
    {
      id: "command",
      label: "Set active event",
      detail: "Pick the event this alliance is at — schedule stays blank until it is set.",
      href: hubHref("/competition", "command", orgId),
    },
  ]);
}

/** Real slot counts only — never invent DEMO totals. */
export function formatLineupMetric(value: unknown, loaded: boolean): string {
  if (!loaded) return "…";
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n < 0) return "0";
  return Math.floor(n).toLocaleString();
}

/**
 * Coverage / double rates from real slots only — blank until loaded; never DEMO %.
 * Null rates (no slots) render as an em dash, not 0%.
 */
export function formatLineupCoverage(value: unknown, loaded: boolean): string {
  if (!loaded) return "…";
  if (value == null) return "—";
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return "—";
  return `${Math.round(Math.min(1, n) * 100)}%`;
}

/** Hide zeroed KPI tiles when the board has no real slots — avoids DEMO %. */
export function shouldShowLineupSummaryTiles(totalSlots: number): boolean {
  return totalSlots > 0;
}

/** True when live coverage has no schedule slots yet — Soft-UI empty. */
export function isLineupBoardEmpty(input: { totalSlots: number }): boolean {
  return input.totalSlots === 0;
}

/** Deep-link into Scouting for a specific match/team — hubHref + query only. */
export function lineupScoutNowHref(
  orgId: string | null | undefined,
  matchKey: string,
  teamKey: string,
): string {
  const base = hubHref("/competition", "scouting", orgId);
  const params = new URLSearchParams({ matchKey, teamKey });
  const eventKey = parseMatchKey(matchKey)?.eventKey;
  if (eventKey) params.set("eventKey", eventKey);
  return `${base}&${params.toString()}`;
}

/**
 * Optional live-board interval. Manual refresh is the default; leads can opt
 * into minute updates, paused while the tab is hidden.
 */
export const LINEUP_POLL_MS = 60_000;

/** Poll only while the tab is visible — battery-safe for pit tablets. */
export function shouldPollLineup(visibilityState: string | null | undefined): boolean {
  return visibilityState !== "hidden";
}

/** DB rows the coverage route joins — matches_ref alliances as stored (JSONB). */
export type LineupMatchRow = {
  matchKey: string;
  matchNumber: number;
  compLevel: string;
  setNumber?: number;
  redAlliance: { teamKeys?: string[]; team_keys?: string[] } | string[] | null;
  blueAlliance: { teamKeys?: string[]; team_keys?: string[] } | string[] | null;
  eventTime?: string | null;
};

export type LineupAssignmentCountRow = {
  matchKey: string;
  teamKey: string;
  count: number;
  assignedScouts?: Array<{ userId: string; name: string; role: string }>;
};

/** One row per signed-in scout's match entry — never typed scout names. */
export type LineupEntryScoutRow = {
  matchKey: string;
  teamKey: string;
  scoutUserId: string;
  scoutName: string | null;
};

function lineupTeamKeys(
  alliance: LineupMatchRow["redAlliance"] | LineupMatchRow["blueAlliance"],
): string[] {
  if (Array.isArray(alliance)) return alliance.filter((value): value is string => typeof value === "string");
  if (!alliance || typeof alliance !== "object") return [];
  const keys = alliance.teamKeys ?? alliance.team_keys ?? [];
  return keys.filter((value): value is string => typeof value === "string");
}

/**
 * Assemble coverage slots from real schedule + assignment + entry rows only.
 * One slot per (match, alliance robot); counts come straight from the DB rows —
 * never invented, never DEMO %.
 */
export function buildLineupCoverageSlots(input: {
  matches: LineupMatchRow[];
  assignments: LineupAssignmentCountRow[];
  entryScouts: LineupEntryScoutRow[];
}): CoverageSlotInput[] {
  const assignmentCounts = new Map<string, number>();
  for (const row of input.assignments) {
    assignmentCounts.set(`${row.matchKey}|${row.teamKey}`, Number(row.count) || 0);
  }
  const entriesByCell = new Map<string, LineupEntryScoutRow[]>();
  for (const row of input.entryScouts) {
    const key = `${row.matchKey}|${row.teamKey}`;
    const list = entriesByCell.get(key) ?? [];
    list.push(row);
    entriesByCell.set(key, list);
  }
  const slots: CoverageSlotInput[] = [];
  for (const match of input.matches) {
    const alliances: Array<{ alliance: "red" | "blue"; teamKeys: string[] }> = [
      { alliance: "red", teamKeys: lineupTeamKeys(match.redAlliance) },
      { alliance: "blue", teamKeys: lineupTeamKeys(match.blueAlliance) },
    ];
    for (const { alliance, teamKeys } of alliances) {
      for (const teamKey of teamKeys) {
        if (typeof teamKey !== "string" || !teamKey) continue;
        const key = `${match.matchKey}|${teamKey}`;
        const entries = entriesByCell.get(key) ?? [];
        const scoutUserIds: string[] = [];
        const scoutNames: string[] = [];
        for (const entry of entries) {
          if (scoutUserIds.includes(entry.scoutUserId)) continue;
          scoutUserIds.push(entry.scoutUserId);
          scoutNames.push(entry.scoutName || "Team scout");
        }
        slots.push({
          matchKey: match.matchKey,
          teamKey,
          matchNumber: match.matchNumber,
          compLevel: match.compLevel,
          setNumber: match.setNumber,
          alliance,
          assignmentCount: assignmentCounts.get(key) ?? 0,
          entryCount: entries.length,
          scoutUserIds,
          scoutNames,
          eventTime: match.eventTime ?? null,
        });
      }
    }
  }
  return slots;
}

/**
 * Default live-window anchor: the first schedule-ordered match that still has a
 * gap (unscouted or assigned-but-empty). Null when nothing needs coverage —
 * the window then starts at the first match.
 */
export function defaultLineupFocusMatchKey(
  slots: Array<{ matchKey: string; status: CoverageGapStatus }>,
): string | null {
  for (const slot of slots) {
    if (slot.status === "unscouted" || slot.status === "assigned") return slot.matchKey;
  }
  return null;
}

/** Classify Lineup Soft-UI shell — never invents DEMO %. */
export function classifyLineupShell(input: {
  loading?: boolean;
  fetchFailed?: boolean;
  status?: "setup_required" | "live" | null;
  orgId?: string | null;
  totalSlots?: number;
}): LineupShellKind {
  if (input.loading) return "loading";
  if (input.fetchFailed) return "error";
  if (input.status === "setup_required" || !input.orgId) return "setup";
  if (isLineupBoardEmpty({ totalSlots: input.totalSlots ?? 0 })) return "empty";
  return "ready";
}

/** Soft-UI empty / setup / error copy — never DEMO %. */
export function lineupShellCopy(kind: LineupShellKind): LineupEmptyCopy {
  switch (kind) {
    case "loading":
      return {
        kind,
        title: "Loading lineup coverage…",
        description:
          "Checking which team you are on and live scouting slots.",
      };
    case "error":
      return {
        kind,
        badge: "Unavailable",
        title: "Could not load lineup coverage",
        description:
          "A network or server issue blocked the coverage board. Retry, or open Scouting / Strategy / Form builder while it reloads.",
      };
    case "setup":
      return {
        kind,
        badge: "Needs setup",
        title: "Choose your team",
        description:
          "Choose your team and the event this alliance is at before coverage gaps appear.",
      };
    case "empty":
      return {
        kind,
        badge: "No schedule yet",
        title: "Waiting on match slots",
        description:
          "Coverage stays blank until the event schedule syncs and scouts start entering rows. Cross-check Scouting, Strategy, and Form builder.",
      };
    default:
      return {
        kind: "ready",
        title: "Live coverage gaps",
        description:
          "Rates use only real assignments and signed-in scout entries.",
      };
  }
}

/** Empty-board sentence. Owners sync; scouts are sent to Scouting. */
export function lineupEmptyDescription(input: {
  eventName?: string | null;
  eventKey?: string | null;
  canAssign: boolean;
}): string {
  const named = scoutEventLabel({ eventName: input.eventName, eventKey: input.eventKey });
  const lead = named ? `${named} has no match schedule yet.` : "No match schedule is synced yet.";
  return input.canAssign
    ? `${lead} Sync Team Data so the schedule can fill in.`
    : `${lead} An owner or admin syncs the schedule. You can still scout.`;
}

/**
 * Soft-UI next actions for Lineup empty/setup shells.
 * Points at Scouting / Strategy / Form builder — never invents DEMO %.
 */
export function lineupNextActions(input: {
  orgId?: string | null;
  shell: LineupShellKind;
  totalSlots?: number;
  unscouted?: number;
  gapCount?: number;
  /** Owner/admin may sync the schedule. Scouts get Scouting instead of Team Data. */
  canAssign?: boolean;
}): LineupNextAction[] {
  const orgId = input.orgId ?? null;
  const unscouted = input.unscouted ?? 0;
  const gapCount = input.gapCount ?? 0;
  const totalSlots = input.totalSlots ?? 0;

  if (!orgId || input.shell === "setup") {
    return setupActionsFrom(lineupSetupSteps(orgId));
  }

  if (input.shell === "error") {
    return [
      {
        id: "retry",
        label: "Retry lineup coverage",
        detail: "Reload real match slots and entries.",
        href: withOrgHref("/scouting/lineup", orgId),
        primary: true,
      },
      {
        id: "scouting",
        label: "Open scouting",
        detail: "Scout rows stay available while the board reloads.",
        href: hubHref("/competition", "scouting", orgId),
      },
      {
        id: "strategy",
        label: "Open Strategy",
        detail: "Event strategy stays available while coverage reloads.",
        href: hubHref("/competition", "strategy", orgId),
      },
      {
        id: "forms",
        label: "Open scouting forms",
        detail: "Form schemas stay available while coverage reloads.",
        href: hubHref("/competition", "forms", orgId),
      },
    ];
  }

  if (input.shell === "empty" || totalSlots === 0) {
    const scoutPrimary = input.canAssign === false;
    return [
      scoutPrimary
        ? {
            id: "scouting",
            label: "Open scouting",
            detail: "Match slots stay blank until an owner or admin syncs the schedule. You can still scout.",
            href: hubHref("/competition", "scouting", orgId),
            primary: true,
          }
        : {
            id: "team-data",
            label: "Sync Team Data",
            detail: "Match slots stay blank until the schedule publishes and syncs.",
            href: withOrgHref("/team/data", orgId),
            primary: true,
          },
      ...(scoutPrimary
        ? []
        : [
            {
              id: "scouting",
              label: "Open scouting",
              detail: "Start assignments once the schedule lands — rates stay blank until then.",
              href: hubHref("/competition", "scouting", orgId),
            },
          ]),
      {
        id: "forms",
        label: "Open scouting forms",
        detail: "Confirm the published schema before scouts enter rows.",
        href: hubHref("/competition", "forms", orgId),
      },
      {
        id: "strategy",
        label: "Open Strategy",
        detail: "Pick desk waits on the same real schedule.",
        href: hubHref("/competition", "strategy", orgId),
      },
    ];
  }

  return [
    {
      id: "gaps",
      label: gapCount > 0 || unscouted > 0 ? "Cover open gaps" : "Coverage looks solid",
      detail:
        gapCount > 0 || unscouted > 0
          ? `${Math.max(gapCount, unscouted)} slot${Math.max(gapCount, unscouted) === 1 ? "" : "s"} still need a scout — jump from Needs coverage.`
          : "The live window counts only the entries your scouts saved.",
      href: gapCount > 0 || unscouted > 0 ? "#lineup-gaps" : hubHref("/competition", "scouting", orgId),
      primary: true,
    },
    {
      id: "scouting",
      label: "Open scouting",
      detail: "Fill match rows from signed-in scouts — never typed names.",
      href: hubHref("/competition", "scouting", orgId),
    },
    {
      id: "strategy",
      label: "Open Strategy",
      detail: "Cross-check pick desk coverage against this live board.",
      href: hubHref("/competition", "strategy", orgId),
    },
    {
      id: "forms",
      label: "Open scouting forms",
      detail: "Adjust the published schema if scouts need different fields.",
      href: hubHref("/competition", "forms", orgId),
    },
  ];
}

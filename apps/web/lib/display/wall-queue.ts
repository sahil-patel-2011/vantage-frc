import { parseNexusEvent } from "@vantage/reference";
import { emptyNexusQueueSnapshot } from "../command/nexus-queue";
import type { DisplaySnapshot } from "./index";

type SnapshotRead = DisplaySnapshot & { queueSource?: { live: unknown; syncedAt: string } | null };
export function projectWallSnapshot(input: SnapshotRead): DisplaySnapshot {
  const { queueSource, ...snapshot } = input;
  const key = snapshot.activeEvent?.eventKey, next = snapshot.nextMatch;
  if (!queueSource?.live || !key || !next) return snapshot;
  const event = parseNexusEvent(queueSource.live, key, queueSource.syncedAt);
  const team = String(snapshot.organization.teamNumber);
  const row = event?.matches.find(m => (m.redTeams.includes(team) || m.blueTeams.includes(team)) &&
    (m.matchKey === next.matchKey || (!m.matchKey && next.compLevel === "qm" && m.label === `Qualification ${next.matchNumber}`)));
  if (!event || !row) return snapshot;
  return { ...snapshot, queue: { ...emptyNexusQueueSnapshot(), serverNowMs: event.serverNowMs,
    fetchedAtMs: Number.isFinite(Date.parse(queueSource.syncedAt)) ? Date.parse(queueSource.syncedAt) : null, ourMatches: [row] } };
}

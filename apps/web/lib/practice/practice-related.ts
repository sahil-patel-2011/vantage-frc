import { teamHubRelatedLinks } from "../team/team-related";
import { sessionStats, type DriverSession, type LinkableAttendance } from "../driver-practice";
import { pathAllowedByHubAccess, type ClientHubAccessRow } from "../nav/hub-access-filter";

/**
 * Deep-link into Attendance for a linked roll call.
 * Uses real attendance_events.id and occurred_on — never invents attendance %.
 */
export function attendanceRollCallHref(
  orgId?: string | null,
  options?: { eventId?: string | null; occurredOn?: string | null },
): string {
  const params = new URLSearchParams();
  params.set("tab", "attendance");
  if (orgId) params.set("orgId", orgId);
  if (options?.eventId) params.set("eventId", options.eventId);
  if (options?.occurredOn) params.set("occurredOn", options.occurredOn);
  return `/team?${params.toString()}`;
}

/** Option label for attendance pickers — date from occurred_on only. */
export function formatAttendanceOption(
  event: Pick<LinkableAttendance, "title" | "occurredOn" | "kind">,
  fmtDate: (ymd: string) => string,
): string {
  const date = event.occurredOn ? fmtDate(event.occurredOn) : "";
  const kind = event.kind ? event.kind : "";
  if (date && kind) return `${event.title} · ${date} · ${kind}`;
  if (date) return `${event.title} · ${date}`;
  return event.title;
}

/**
 * Session list subtitle from logged cycles only.
 * Omits missing reps / success — never invents DEMO attendance %.
 */
export function formatSessionEvidence(session: Pick<DriverSession, "cycles" | "goal" | "attendanceEventTitle" | "buildTaskTitle">): string {
  const stats = sessionStats(session.cycles);
  const parts: string[] = [];
  if (stats.reps > 0) {
    parts.push(`${stats.reps} rep${stats.reps === 1 ? "" : "s"}`);
    if (stats.avgSeconds != null) {
      const avg = stats.avgSeconds % 1 === 0 ? String(stats.avgSeconds) : stats.avgSeconds.toFixed(2);
      parts.push(`${avg}s avg`);
    }
    if (stats.successRate != null) parts.push(`${stats.successRate}% made`);
  } else {
    parts.push("No reps logged yet");
  }
  if (session.goal.trim()) parts.push("Has goal");
  if (session.attendanceEventTitle) parts.push("Roll call linked");
  if (session.buildTaskTitle) parts.push("Task linked");
  return parts.join(" · ");
}

/** The selected session already owns its roll-call and task links. Keep only distinct destinations. */
export function practiceRelatedLinks(
  orgId: string,
  selected: Pick<DriverSession, "attendanceEventId" | "buildTaskId"> | null,
  hubAccess?: ClientHubAccessRow[] | null,
) {
  if (!orgId) return [{ id: "workspace", label: "Choose your team", href: "/workspace" }];
  return teamHubRelatedLinks(orgId, { include: ["calendar", "attendance", "todos", "batteries", "messages"] })
    .filter((link) => {
      if (!pathAllowedByHubAccess(link.href, hubAccess)) return false;
      if (link.id === "attendance") return !selected || Boolean(selected.attendanceEventId);
      if (link.id === "todos") return !selected?.buildTaskId;
      return true;
    });
}

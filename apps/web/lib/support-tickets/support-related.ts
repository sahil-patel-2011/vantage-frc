import { withOrgHref } from "../nav/product-nav";
import type { SupportTicket, SupportTicketStatus } from "./types";

/** Soft-UI related surfaces for team support tickets (never DEMO placeholders). */
export const SUPPORT_RELATED_LINKS = [
  { id: "account", label: "Account", path: "/account" },
  { id: "help", label: "App manual", path: "/docs" },
  { id: "workspace", label: "Your team", path: "/workspace" },
  { id: "notifications", label: "Notifications", path: "/notifications" },
  { id: "preferences", label: "Notification settings", path: "/notifications/preferences" },
] as const;

export type SupportRelatedId = (typeof SUPPORT_RELATED_LINKS)[number]["id"];

export type SupportRelatedLink = {
  id: SupportRelatedId;
  label: string;
  href: string;
};

/** Account and manual links below the ticket form. */
export function supportRelatedLinks(
  orgId?: string | null,
  options?: { active?: SupportRelatedId; include?: SupportRelatedId[] },
): SupportRelatedLink[] {
  const include = options?.include ? new Set(options.include) : null;
  return SUPPORT_RELATED_LINKS.filter((link) => {
    if (link.id === options?.active) return false;
    if (include && !include.has(link.id)) return false;
    return true;
  }).map((link) => ({
    id: link.id,
    label: link.label,
    href: withOrgHref(link.path, orgId),
  }));
}

export type SupportTicketSummary = {
  total: number;
  open: number;
  inProgress: number;
  awaitingReply: number;
  resolved: number;
  closed: number;
};

/** True when the member is still waiting on a platform reply (real ticket only). */
export function ticketAwaitsReply(ticket: SupportTicket): boolean {
  if (ticket.adminResponse?.trim()) return false;
  return ticket.status === "open" || ticket.status === "in_progress";
}

/**
 * Counts from submitted tickets only — empty list stays zero, never DEMO tickets.
 */
export function summarizeSupportTickets(tickets: SupportTicket[]): SupportTicketSummary {
  const summary: SupportTicketSummary = {
    total: tickets.length,
    open: 0,
    inProgress: 0,
    awaitingReply: 0,
    resolved: 0,
    closed: 0,
  };
  for (const ticket of tickets) {
    if (ticket.status === "open") summary.open += 1;
    else if (ticket.status === "in_progress") summary.inProgress += 1;
    else if (ticket.status === "resolved") summary.resolved += 1;
    else if (ticket.status === "closed") summary.closed += 1;
    if (ticketAwaitsReply(ticket)) summary.awaitingReply += 1;
  }
  return summary;
}

/** Soft-UI badge tone for ticket status — never a DEMO tone. */
export function supportStatusTone(status: SupportTicketStatus): "good" | "setup" | "" {
  if (status === "resolved") return "good";
  if (status === "open" || status === "in_progress") return "setup";
  return "";
}

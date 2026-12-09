import { describe, expect, it } from "vitest";
import {
  summarizeSupportTickets,
  supportRelatedLinks,
  supportStatusTone,
  ticketAwaitsReply,
} from "./support-related";
import type { SupportTicket } from "./types";

function ticket(partial: Partial<SupportTicket> & Pick<SupportTicket, "id" | "status">): SupportTicket {
  return {
    orgId: "org-1",
    userId: "user-1",
    subject: "Save fails",
    body: "Match scouting would not save.",
    adminResponse: null,
    adminUserId: null,
    respondedAt: null,
    createdAt: "2026-07-18T12:00:00.000Z",
    updatedAt: "2026-07-18T12:00:00.000Z",
    ...partial,
  };
}

describe("support Soft-UI helpers", () => {
  it("keeps each destination once, including working inbox settings for the current team", () => {
    const destinations = supportRelatedLinks("org-1").map(({ href }) => href);
    expect(destinations).toEqual([
      "/account?orgId=org-1",
      "/docs?orgId=org-1",
      "/workspace?orgId=org-1",
      "/notifications?orgId=org-1",
      "/notifications/preferences?orgId=org-1",
    ]);
  });

  it("includes Help when requested", () => {
    const links = supportRelatedLinks(null, { include: ["account", "help"] });
    expect(links.map((l) => l.id)).toEqual(["account", "help"]);
    expect(links.find((l) => l.id === "help")?.href).toBe("/docs");
  });

  it("leaves choosing a team to the setup action and keeps help available", () => {
    const destinations = supportRelatedLinks(null, { active: "workspace" }).map(({ href }) => href);
    expect(destinations).not.toContain("/workspace");
    expect(destinations).toContain("/docs");
    expect(destinations).toContain("/notifications/preferences");
  });

  it("summarizes only real tickets — empty stays zero", () => {
    expect(summarizeSupportTickets([])).toEqual({
      total: 0,
      open: 0,
      inProgress: 0,
      awaitingReply: 0,
      resolved: 0,
      closed: 0,
    });
    const summary = summarizeSupportTickets([
      ticket({ id: "1", status: "open" }),
      ticket({
        id: "2",
        status: "in_progress",
        adminResponse: "Looking into it",
        respondedAt: "2026-07-18T13:00:00.000Z",
      }),
      ticket({ id: "3", status: "resolved", adminResponse: "Fixed", respondedAt: "2026-07-18T14:00:00.000Z" }),
    ]);
    expect(summary.total).toBe(3);
    expect(summary.open).toBe(1);
    expect(summary.inProgress).toBe(1);
    expect(summary.awaitingReply).toBe(1);
    expect(summary.resolved).toBe(1);
  });

  it("detects awaiting reply only without a platform response", () => {
    expect(ticketAwaitsReply(ticket({ id: "a", status: "open" }))).toBe(true);
    expect(
      ticketAwaitsReply(
        ticket({ id: "b", status: "open", adminResponse: "Ack", respondedAt: "2026-07-18T13:00:00.000Z" }),
      ),
    ).toBe(false);
    expect(ticketAwaitsReply(ticket({ id: "c", status: "closed" }))).toBe(false);
  });

  it("maps status tones without DEMO", () => {
    expect(supportStatusTone("open")).toBe("setup");
    expect(supportStatusTone("resolved")).toBe("good");
    expect(supportStatusTone("closed")).toBe("");
  });
});

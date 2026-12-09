import { describe, expect, it } from "vitest";
import type { DriverSession } from "../driver-practice";
import {
  attendanceRollCallHref,
  formatAttendanceOption,
  formatSessionEvidence,
  practiceRelatedLinks,
} from "./practice-related";

function session(partial: Partial<DriverSession> & Pick<DriverSession, "id" | "title">): DriverSession {
  return {
    eventKey: null,
    sessionDate: "2026-07-10",
    driverUserId: null,
    driverName: null,
    location: "",
    goal: "",
    notes: "",
    attendanceEventId: null,
    attendanceEventTitle: null,
    attendanceOccurredOn: null,
    buildTaskId: null,
    buildTaskTitle: null,
    createdAt: "2026-07-10T00:00:00.000Z",
    updatedAt: "2026-07-10T00:00:00.000Z",
    cycles: [],
    ...partial,
  };
}

describe("practice Soft-UI helpers", () => {
  it("builds attendance roll-call links with eventId and occurred_on", () => {
    expect(attendanceRollCallHref("org-1", { eventId: "ev-1", occurredOn: "2026-07-12" })).toBe(
      "/team?tab=attendance&orgId=org-1&eventId=ev-1&occurredOn=2026-07-12",
    );
    expect(attendanceRollCallHref(null)).toBe("/team?tab=attendance");
  });

  it("formats attendance options from occurred_on — never attendance %", () => {
    expect(
      formatAttendanceOption({ title: "Sat practice", occurredOn: "2026-07-12", kind: "practice" }, () => "Sat, Jul 12"),
    ).toBe("Sat practice · Sat, Jul 12 · practice");
    expect(JSON.stringify(formatAttendanceOption({ title: "x", occurredOn: "2026-07-12", kind: "practice" }, (d) => d))).not.toMatch(
      /%/,
    );
  });

  it("formats session evidence from logged cycles only", () => {
    expect(formatSessionEvidence(session({ id: "s1", title: "Empty" }))).toBe("No reps logged yet");
    expect(
      formatSessionEvidence(
        session({
          id: "s2",
          title: "Field",
          goal: "Sub-6s",
          attendanceEventTitle: "Sat roll",
          cycles: [
            {
              id: "c1",
              sessionId: "s2",
              action: "Score",
              seconds: 5,
              success: true,
              note: "",
              repIndex: 0,
              createdAt: "2026-07-10T00:00:00.000Z",
            },
          ],
        }),
      ),
    ).toBe("1 rep · 5s avg · 100% made · Has goal · Roll call linked");
  });

  it("offers each related destination once and never sends the user back to Practice to start a session", () => {
    const links = practiceRelatedLinks("org-1", null);
    expect(links.map((link) => link.id)).toEqual(["calendar", "attendance", "todos", "batteries", "messages"]);
    expect(links.every((link) => link.href === `/team?tab=${link.id}&orgId=org-1`)).toBe(true);
  });

  it("omits a destination the selected session already opens but keeps People for a record-specific roll call", () => {
    const ids = (attendanceEventId: string | null, buildTaskId: string | null) =>
      practiceRelatedLinks("org-1", { attendanceEventId, buildTaskId }).map((link) => link.id);
    expect(ids(null, null)).toEqual(["calendar", "todos", "batteries", "messages"]);
    expect(ids("roll-1", "task-1")).toEqual(["calendar", "attendance", "batteries", "messages"]);
  });

  it("sends a missing team to the team picker", () => {
    expect(practiceRelatedLinks("", null)).toEqual([{ id: "workspace", label: "Choose your team", href: "/workspace" }]);
  });

  it("only lists the allowed tools for a member with restricted Team tabs", () => {
    const links = practiceRelatedLinks("org-1", null, [{ hubId: "team", allowedTabIds: ["practice", "calendar"] }]);
    expect(links.map((link) => link.id)).toEqual(["calendar"]);
  });
});

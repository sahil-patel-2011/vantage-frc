import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadEventAnalytics } from "./event-analytics-load";
import { loadLeadSummary } from "./lead-summary-load";
import { summarizeScouting } from "./lead-summary";

vi.mock("./lead-summary-load", () => ({ loadLeadSummary: vi.fn() }));
vi.mock("./event-validation-load", () => ({ loadEventValidations: async () => ({ rows: [
  { schemaId: "v1", fieldKey: "finish", status: "match" }, { schemaId: "v2", fieldKey: "finish", status: "match" },
] }) }));
vi.mock("../strategy/placement-evidence-load", () => ({ loadPlacementEvidence: async () => [] }));

const summary = summarizeScouting({ roster: [], ownTeamNumber: null, matches: [], entries: [], assignments: [], userId: "me",
  members: [{ userId: "me", name: "Scout", role: "scout" }, { userId: "other", name: "Other", role: "scout" }] });

describe("role and version boundaries on event analytics", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it.each([true, false])("limits the contributor drilldown at read time (lead: %s)", async canLead => {
    vi.mocked(loadLeadSummary).mockResolvedValue({ ...summary, eventKey: "event", eventName: null, status: "ready", canLead,
      openDisagreements: null, scouts: summary.scouts.filter(s => canLead || s.userId === "me") });
    const query = vi.fn(async (sql: string, params: unknown[]) => {
      if (sql.includes("WITH reported AS")) {
        expect(params).toEqual(["org", "event", canLead ? null : "me"]);
        expect(sql).toContain("e.scout_user_id=$3::uuid");
        return { rows: [{ teamKey: "frc42", userId: "me", pitReports: 0, robotMatches: 1 }] };
      }
      if (sql.includes("WITH reports AS")) return { rows: ["v1", "v2"].map((schemaId, i) => ({
        schemaId, key: "finish", kind: "match", version: i + 1, form: "Match", label: "Finish",
        field: { label: "Finish", key: "finish", type: "boolean", config: { officialComparison: i ? "none" : "climb" } },
        reports: 1, answered: 1, subjects: 1, lowConfidence: 0, measured: null,
      })) };
      return { rows: [{ robots: 1, robotMatches: 1, reports: 1 }] };
    });
    const view = await loadEventAnalytics({ query } as never, { orgId: "org", eventKey: "event", userId: "me" });
    expect(view?.contributors).toHaveLength(canLead ? 2 : 1);
    expect(view?.contributors.find(c => c.userId === "me")?.targets).toEqual([{ teamKey: "frc42", robotMatches: 1, pitReports: 0 }]);
    expect(view?.questions.map(q => q.agreed)).toEqual([1, 0]);
  });
});

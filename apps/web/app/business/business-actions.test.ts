import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BusinessView, GrantApplication, PurchaseRequest, Sponsor } from "../../lib/business/portal";
import { SPONSOR_PIPELINE_STAGES } from "../../lib/sponsors/pipeline";
import { Overview } from "./business-panels";
import { SponsorPipelinePanel } from "./sponsor-pipeline-panel";

const view: BusinessView = {
  status: "live", orgId: "team-1", orgName: "Team One", teamNumber: 1, seasonYear: 2026,
  seasons: [2026], role: "owner", canManageFinance: true, canManageFinances: true,
  budget: {
    totalBudgetCents: 0, fundraisingGoalCents: 0, sponsorIncomeCents: 0, grantIncomeCents: 0,
    requestedCents: 0, committedCents: 0, spentCents: 0, remainingCents: 0, monthlySpend: [],
  },
  impact: { activities: 0, hours: 0, peopleReached: 0 },
  fundraisingProgress: {
    goalCents: 10000, actualCashCents: 0, grantIncomeCents: 0, actualCents: 0,
    pledgedPipelineCents: 0, remainingCents: 10000, percentOfGoal: 0, stages: [],
  },
  categories: [], purchases: [], sponsors: [], sponsorReminders: [],
  interactions: [], prospects: [], grants: [], awards: [], drafts: [],
};
const sponsor: Sponsor = {
  id: "s1", name: "First sponsor", status: "prospect", pipelineStage: "prospect", tier: null,
  website: null, industry: null, contactName: null, contactEmail: null, relationshipOwner: null,
  lastContactOn: null, nextFollowUpOn: null, notes: null, askCents: 0, pledgedCents: 0,
  thankYouDueOn: null, renewalDueOn: null, lifetimeCents: 0, seasonCents: 0, seasonCashCents: 0,
};
const grant: GrantApplication = {
  id: "g1", title: "First grant", funder: "Foundation", purpose: "Parts", deadline: "2026-03-01",
  status: "drafting", requestedCents: 500, awardedCents: 0, sourceUrl: null,
  eligibility: null, requirements: null, ownerName: null, updatedAt: "",
};
const order: PurchaseRequest = {
  id: "p1", itemName: "Axle", vendor: "Vendor", itemUrl: null, categoryId: null, categoryName: null,
  quantity: 1, unitPriceCents: 250, shippingCents: 0, totalCents: 250, purpose: "Drive train",
  status: "submitted", requestedByName: "Driver", requestedAt: "", neededBy: null, orderedOn: null,
};
const renderOverview = (overrides: Partial<BusinessView> = {}) =>
  renderToStaticMarkup(createElement(Overview, { view: { ...view, ...overrides }, setTab: () => {} }));

describe("Business task controls", () => {
  it("keeps all attention items, with one control per shared destination and links for individual orders", () => {
    const html = renderOverview({
      sponsors: [sponsor, { ...sponsor, id: "s2", name: "Second sponsor" }],
      sponsorReminders: [{ sponsorId: "s1", sponsorName: "First sponsor", kind: "thank_you", message: "Send a note", dueOn: "2026-02-01" }],
      grants: [grant, { ...grant, id: "g2", title: "Second grant" }],
      purchases: [order, { ...order, id: "p2", status: "approved" }],
    });
    for (const text of ["First sponsor", "Second sponsor", "Send a note", "First grant", "Second grant"]) {
      expect(html).toContain(text);
    }
    for (const id of ["p1", "p2"]) expect(html).toContain(`/orders?orgId=team-1&amp;season=2026&amp;orderId=${id}`);
    expect(html.match(/Review sponsor follow-ups/g)).toHaveLength(1);
    expect(html.match(/Review grant deadlines/g)).toHaveLength(1);
    expect(html.match(/href="\/costs\?orgId=team-1&amp;season=2026"/g)).toHaveLength(1);
    expect(html).not.toMatch(/>Open<\/button>|Open sponsors/);
  });

  it("keeps the normal pipeline entry when nothing needs attention and hides it when sponsors are disabled", () => {
    const ordinary = renderOverview();
    expect(ordinary.match(/Open sponsors/g)).toHaveLength(1);
    expect(ordinary).toContain("Nothing waiting.");
    expect(ordinary).not.toContain("Review grant deadlines");
    const healthy = { ...sponsor, lastContactOn: new Date().toISOString().slice(0, 10) };
    expect(renderOverview({ sponsors: [healthy] }).match(/Open sponsors/g)).toHaveLength(1);
    expect(renderOverview({ sponsorsAllowed: false, sponsors: [sponsor] })).not.toMatch(/Open sponsors|Review sponsor follow-ups|First sponsor/);
  });

  it("offers a reader the spending plan without promising they can change its goal", () => {
    const recorded = { grants: [grant], fundraisingProgress: { ...view.fundraisingProgress, goalCents: 0 } };
    expect(renderOverview(recorded)).toContain("Set a fundraising goal");
    const reader = renderOverview({ ...recorded, role: "viewer", canManageFinance: false, canManageFinances: false });
    expect(reader).toContain("View spending plan");
    expect(reader).not.toContain("Set a fundraising goal");
  });

  it("gives a lead one native stage picker with every transition, and a member no write control on the card", () => {
    const render = (canManage: boolean, busy = false) => renderToStaticMarkup(createElement(SponsorPipelinePanel, {
      view: { ...view, role: canManage ? "admin" : "scout", canManageFinance: canManage, canManageFinances: false, sponsors: [sponsor] },
      busy, submit: async () => {}, mutate: async () => {}, research: async () => {},
    }));
    const footer = render(true, true).match(/<footer class="biz-pipeline-actions">([\s\S]*?)<\/footer>/)?.[1];
    expect(footer).toMatch(/<select[^>]*aria-label="Pipeline stage for First sponsor"[^>]*disabled/);
    expect(footer).not.toContain("<button");
    for (const stage of SPONSOR_PIPELINE_STAGES) expect(footer).toContain(`value="${stage}"`);
    expect(render(false)).not.toContain("biz-pipeline-actions");
  });
});

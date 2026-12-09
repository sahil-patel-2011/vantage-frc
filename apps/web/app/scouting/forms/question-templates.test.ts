import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { validatePayload, type EntryType, type SchemaDefinition } from "@vantage/scouting";
import { fieldRolesFromSchemaDefinitions } from "@vantage/prediction-strategy";
import { officialComparisonForField } from "@vantage/scouting/official-fields";
import { definitionFromDraft, draftFromDefinition, newDraftQuestion, parseOptionRows, previewFieldForQuestion, validateDraft } from "../../../lib/scouting/form-builder";
import { parseFormEditorDraft } from "../../../lib/scouting/form-editor-draft";
import { schemaPublicationRequest } from "../../../lib/scouting/schema-publication";
import { answersToSave } from "../../../lib/scouting/entry-answers";
import { defaultQuestions } from "./forms-model";
import { FormsTabletPreview } from "./forms-tablet-preview";
import { formGameYears, planQuestionTemplate, seasonTemplateLabel } from "./question-templates";

const id = "11111111-1111-4111-8111-111111111111";
function practice(type: EntryType, year = 2027) {
  return planQuestionTemplate({ type, year, template: "placement", published: false, questions: defaultQuestions(type, year) });
}

describe("season and placement starters", () => {
  it("offers next season for preparation without changing archived, released, or awaiting-manual defaults", () => {
    expect(formGameYears(2018, new Date("2026-12-01"))).toEqual([2027, 2026, 2025, 2024, 2018]);
    expect(formGameYears(2026, new Date("2026-04-01"))).not.toContain(2027);
    expect(seasonTemplateLabel(2026)).toBe("2026 season starter");
    expect(seasonTemplateLabel(2027)).toBe("General scouting starter");
    expect(defaultQuestions("match", 2026).some(q => q.key === "auto_fuel")).toBe(true);
    expect(defaultQuestions("match", 2027).some(q => q.key === "placements_made")).toBe(false);
    const restored = planQuestionTemplate({ type: "match", year: 2026, template: "season", published: false, questions: practice("match", 2026).questions });
    expect(restored.replace).toBe(true);
    expect(restored.questions.some(q => q.key === "auto_fuel")).toBe(true);
    expect(restored.questions.some(q => q.key === "placements_made")).toBe(false);
  });

  it.each(["match", "pit"] as const)("previews and validates the %s practice set for publishing without a database", type => {
    for (const year of [2025, 2026, 2027]) {
      const { replace, additions, questions } = practice(type, year);
      expect(replace).toBe(true);
      expect(questions).toEqual(additions);
      const definition = definitionFromDraft("Practice", questions);
      expect(questions.map(previewFieldForQuestion)).toEqual(definition.fields);
      expect(validateDraft("Practice", questions, type)).toMatchObject({ ok: true, budget: { status: "healthy" }, pitClaim: { status: "ok" } });
      expect(schemaPublicationRequest.safeParse({ orgId: id, type, year, baseSchemaId: null, definition }).success).toBe(true);
      expect(questions.every(q => !q.required)).toBe(true);
      const markup = renderToStaticMarkup(createElement(FormsTabletPreview, { type, title: "Practice", questions }));
      expect(markup).toContain(type === "match" ? "Successful placements" : "Placement mechanisms");
      expect(markup).toContain(type === "match" ? "Levels placed on" : "Gripper");
      expect(markup).toContain("answers here are not saved");
    }
  });

  it("keeps missed, successful, unseen and pit observations distinct; assigns no points or official outcome", () => {
    const match = definitionFromDraft("Match", practice("match").questions);
    const pit = definitionFromDraft("Pit", practice("pit").questions);
    expect(match.fields.filter(f => f.type === "counter").map(f => f.config?.placementObservation)).toEqual(["made", "missed"]);
    const observed = { placements_missed: 0, placement_levels: ["Low", "High"] };
    expect(answersToSave(match.fields, observed)).toEqual(observed);
    expect(validatePayload(match, observed)).toEqual([]);
    expect(validatePayload(match, { placements_made: -1, placements_missed: 0.5 })).toHaveLength(2);
    expect(validatePayload(pit, { placement_mechanisms: ["Elevator", "Gripper", "Arm"], pit_placement_levels: ["Middle"] })).toEqual([]);
    expect(match.fields.every(f => officialComparisonForField(f).kind === null)).toBe(true);
    expect(fieldRolesFromSchemaDefinitions([match, pit])).toEqual({ placement_notes: "notes", pit_placement_notes: "notes" });
    expect(pit.fields.some(f => match.fields.some(m => m.key === f.key))).toBe(false);
  });

  it("never overwrites a published starter, an edited draft, or a colliding custom question", () => {
    const options = { template: "placement" as const, type: "match" as const, year: 2026 };
    const season = defaultQuestions("match", 2026);
    const published = planQuestionTemplate({ ...options, questions: season, published: true });
    expect(published.replace).toBe(false);
    expect(published.questions.slice(0, season.length)).toEqual(season);
    const custom = [
      ...season, newDraftQuestion({ key: "placements_made", label: "Our counter", kind: "number" }),
      newDraftQuestion({ key: "my_field", label: "Missed placements" }), newDraftQuestion({ label: "Placement levels" }),
    ];
    const added = planQuestionTemplate({ ...options, questions: custom, published: false });
    expect(added.replace).toBe(false);
    expect(added.questions.slice(0, custom.length)).toEqual(custom);
    expect(added.additions.map(q => q.key)).toEqual(["placement_notes"]);
    expect(planQuestionTemplate({ ...options, questions: added.questions, published: false }).additions).toEqual([]);
  });

  it("preserves conditional fields, custom config and prior answer keys through local recovery and publish", () => {
    const original: SchemaDefinition = { title: "Team's own form", fields: [
      { key: "how", label: "How did it run?", type: "select", options: ["Fast, then slow", "Steady"] },
      { key: "counts", label: "Cycles", type: "multi_counter", disagreementThreshold: 2, required: false, config: {
        role: "none", visibleWhen: { fieldKey: "how", equals: "Steady" }, counters: [{ key: "old_A", label: "Tall" }], futureSetting: { keep: true },
      } },
    ] };
    const questions = draftFromDefinition(original).questions;
    expect(parseOptionRows(questions[0]!.optionsText)).toEqual(original.fields[0]!.options);
    expect(questions[1]!.visibleWhen).toEqual(original.fields[1]!.config!.visibleWhen);
    const plan = planQuestionTemplate({ type: "match", year: 2027, published: true, questions, template: "placement" });
    const scope = { type: "match" as const, year: 2027, userId: "lead", orgId: id };
    const recovered = parseFormEditorDraft(JSON.stringify({ ...scope, format: 1, editorId: id, savedAt: new Date().toISOString(),
      baseSchemaId: id, acknowledgeBudget: false, title: original.title, questions: plan.questions }), scope)!;
    expect(definitionFromDraft(recovered.title, recovered.questions).fields.slice(0, 2)).toEqual(original.fields);
    const edited = recovered.questions.map(q => q.key === "counts" ? { ...q, visibleWhen: null, chart: "bar" as const } : { ...q, label: `${q.label}!` });
    const next = definitionFromDraft(recovered.title, edited);
    expect(next.fields[1]!.config).toEqual({ role: "none", counters: [{ key: "old_A", label: "Tall" }], futureSetting: { keep: true }, chart: "bar" });
    expect(next.fields.filter(f => f.key.startsWith("placements_")).map(f => f.key)).toEqual(["placements_made", "placements_missed"]);
    expect(schemaPublicationRequest.safeParse({ orgId: id, type: "match", year: 2027, baseSchemaId: id, definition: next }).success).toBe(true);
  });
});

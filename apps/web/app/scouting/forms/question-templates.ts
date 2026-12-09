import { availableSeasonYears, isManualPublished, upcomingGameYear } from "@vantage/game-year";
import type { EntryType, SchemaDefinition } from "@vantage/scouting";
import { definitionFromDraft, draftFromDefinition, type DraftQuestion } from "../../../lib/scouting/form-builder";
import { latestScoutingYear } from "../../../lib/scouting/free-scout";
import { canonicalJson } from "../../../lib/scouting/publish-confirm";
import { defaultQuestions } from "./forms-model";

export type QuestionTemplate = "season" | "placement";

// These are practice targets, not a game's level names or point values.
const levels = ["Low", "Middle", "High"];
const count = { steps: [1], min: 0, integer: true, requireObservation: true, officialComparison: "none" };
const placement: Record<EntryType, SchemaDefinition> = {
  match: {
    title: "Placement practice",
    fields: [
      { key: "placements_made", label: "Successful placements", type: "counter", config: { ...count, placementObservation: "made" },
        helpText: "Count each piece that stayed on its target. Leave blank if you did not watch." },
      { key: "placements_missed", label: "Missed placements", type: "counter", config: { ...count, placementObservation: "missed" },
        helpText: "Count each placement attempt that missed or dropped the piece. Skip attempts you could not see." },
      { key: "placement_levels", label: "Levels placed on", type: "multi_select", options: levels,
        config: { scoutPhase: "review", officialComparison: "none" }, helpText: "Which heights did you see the robot successfully place on?" },
      { key: "placement_notes", label: "Placement notes", type: "long_text", config: { role: "notes", scoutPhase: "review" },
        helpText: "What helped the robot line up, or made it miss?" },
    ],
  },
  pit: {
    title: "Placement practice",
    fields: [
      { key: "placement_mechanisms", label: "Placement mechanisms", type: "multi_select", options: ["Elevator", "Gripper", "Arm", "Other"],
        helpText: "Select the mechanisms on this robot. An arm or elevator can work together with a gripper." },
      { key: "pit_placement_levels", label: "Levels demonstrated in the pit", type: "multi_select", options: levels,
        helpText: "Select only the heights you saw demonstrated. Leave blank if there was no demo." },
      { key: "placement_pickup", label: "Pickup sources", type: "multi_select", options: ["Floor", "Loading station", "Other"],
        helpText: "Where does the robot get a piece for placement?" },
      { key: "pit_placement_notes", label: "Mechanism notes", type: "long_text", config: { role: "notes" },
        helpText: "Describe how the robot grips and releases a piece, or what limits its reach." },
    ],
  },
};

/** The builder can prepare the upcoming season before its manual arrives. */
export function formGameYears(selected: number, now = new Date()): number[] {
  return availableSeasonYears([selected, latestScoutingYear(now), upcomingGameYear(now)], now);
}

export function seasonTemplateLabel(year: number): string {
  return isManualPublished(year) ? `${year} season starter` : "General scouting starter";
}

/** Prepare, never publish. Only an untouched, unpublished starter can be swapped as a set. */
export function planQuestionTemplate(input: {
  template: QuestionTemplate; type: EntryType; year: number; published: boolean; questions: DraftQuestion[];
}) {
  const { type, template, questions } = input;
  const current = definitionFromDraft("", questions);
  const starter = definitionFromDraft("", defaultQuestions(type, input.year));
  const other = template === "placement" ? starter : placement[type];
  const replace = !input.published && canonicalJson(current.fields) === canonicalJson(other.fields);
  // Give even a generic starter stable keys before adding it to a custom form.
  const candidates = draftFromDefinition(template === "placement" ? placement[type] : starter).questions;
  const usedKeys = new Set(current.fields.map(field => field.key));
  const usedIds = new Set(questions.map(question => question.id));
  const usedLabels = new Set(questions.map(question => question.label.trim().toLowerCase()));
  const additions = replace ? candidates : candidates.filter(question =>
    !usedKeys.has(question.key!) && !usedIds.has(question.id) && !usedLabels.has(question.label.trim().toLowerCase()));
  return { replace, additions, questions: replace ? additions : [...questions, ...additions] };
}

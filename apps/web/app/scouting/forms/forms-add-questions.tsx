import { useState } from "react";
import type { EntryType } from "@vantage/scouting";
import { Button } from "../../../components/ui";
import { newDraftQuestion, type DraftQuestion } from "../../../lib/scouting/form-builder";
import { MAX_FORM_FIELDS } from "../../../lib/scouting/schema-publication";
import { planQuestionTemplate, seasonTemplateLabel, type QuestionTemplate } from "./question-templates";

/** Choosing a set previews the change. Only the button edits the draft. */
export function FormsAddQuestions({ type, year, questions, published, disabled, initialTemplate, onApply }: {
  type: EntryType; year: number; questions: DraftQuestion[]; published: boolean; disabled: boolean;
  initialTemplate?: QuestionTemplate;
  onApply: (next: DraftQuestion[], focus: string) => void;
}) {
  const [choice, setChoice] = useState<"custom" | QuestionTemplate>(initialTemplate ?? "custom");
  const plan = choice === "custom" ? null : planQuestionTemplate({ questions, published, template: choice, type, year });
  const count = plan?.additions.length ?? 0;
  const overLimit = (plan?.questions.length ?? questions.length + 1) > MAX_FORM_FIELDS;
  const actionLabel = !plan ? "Add question" : !count ? "Already included" : plan.replace
    ? (choice === "placement" ? "Use practice template" : "Use starter questions")
    : `Add ${count} ${count === 1 ? "question" : "questions"}`;
  return (
    <div className="sfb-edit-tools">
      <label>
        <span>Add to this form</span>
        <select value={choice} disabled={disabled} onChange={event => setChoice(event.target.value as typeof choice)}>
          <option value="custom">Custom question</option>
          <option value="placement">Placement practice template</option>
          <option value="season">{seasonTemplateLabel(year)}</option>
        </select>
      </label>
      <Button variant="secondary" type="button" disabled={disabled || overLimit || (plan !== null && !count)} onClick={() => {
        if (plan) {
          if (plan.additions[0]) onApply(plan.questions, plan.additions[0].id);
        } else {
          const question = newDraftQuestion();
          onApply([...questions, question], question.id);
        }
        setChoice("custom");
      }}>
        {actionLabel}
      </Button>
      {overLimit ? <p className="sfb-template-summary app-muted" role="status">This would exceed the limit of {MAX_FORM_FIELDS} questions and headings. Remove some before adding more.</p> : plan ? <p className="sfb-template-summary app-muted" role="status">
        {choice === "placement" ? "For practice, not official scoring. " : ""}
        {plan.replace ? "Replaces the unedited starter questions in this draft. " :
          count ? "Keeps your questions and adds only the missing ones. " : "No new questions to add."}
        {count ? plan.additions.map(question => question.label).join(" · ") : ""}
      </p> : null}
    </div>
  );
}

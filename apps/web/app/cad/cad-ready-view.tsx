"use client";

import type { Dispatch, RefObject, SetStateAction } from "react";
import { PageMain, Button } from "../../components/ui";
import { UsageCutoffBanner } from "../../components/usage-cutoff-banner";
import { classifyLoadFailure, loadFailureCopy } from "../../lib/ui/load-failure";
import type { ListedDocumentElements } from "../../lib/cad/list-document-elements";
import { CadPurchaseRequestPanel } from "./cad-purchase-request";
import { CadViewport } from "./cad-viewport";
import { CadActivityPanel } from "./cad-activity-panel";
import { CadStepPane } from "./cad-step-pane";
import { CadToolsPanel, type CadToolRow } from "./cad-tools-panel";
import { realReturnedId } from "./cad-session";
import { onshapeEditHref } from "../../lib/cad/onshape-edit-link";
import { withOrgHref } from "../../lib/nav/product-nav";
import {
  MODE_LABELS,
  TASK_STATUS_LABELS,
  type AgentMode,
  type AgentPlan,
  type AgentState,
  type AgentTask,
  type CadBusy,
  type CadLoadFailure,
  type PlanStep,
} from "./cad-model";

export type CadReadyViewProps = {
  orgId: string;
  tools: CadToolRow[];
  cutoffCode: string | null;
  url: string;
  setUrl: (value: string) => void;
  bind: () => Promise<void>;
  busy: CadBusy;
  listedElements: ListedDocumentElements;
  workingTabId: string;
  boundElementId: string | undefined;
  switchBoundElement: (elementId: string) => Promise<void>;
  state: AgentState | null;
  boundOk: boolean;
  onshapeOk: boolean;
  loadFailure: CadLoadFailure | null;
  error: string;
  setLoadFailure: Dispatch<SetStateAction<CadLoadFailure | null>>;
  runLoad: () => Promise<unknown>;
  mode: AgentMode;
  setModeManual: (next: AgentMode) => Promise<void>;
  connectionsHref: string;
  logRef: RefObject<HTMLDivElement | null>;
  pendingProposal: {
    mode: AgentMode;
    reasons: string[];
    expiresAt: string;
    message: string;
  } | null;
  countdown: number;
  respondProposal: (accept: boolean) => Promise<void>;
  plan: AgentPlan | null;
  planSteps: PlanStep[];
  setPlanSteps: Dispatch<SetStateAction<PlanStep[]>>;
  planAnswers: string[];
  setPlanAnswers: Dispatch<SetStateAction<string[]>>;
  approvePlan: () => Promise<void>;
  tasks: AgentTask[] | null;
  prompt: string;
  setPrompt: (value: string) => void;
  send: () => Promise<void>;
  composerHint: string;
};

export function CadReadyView({
  orgId,
  tools,
  cutoffCode,
  url,
  setUrl,
  bind,
  busy,
  listedElements,
  workingTabId,
  boundElementId,
  switchBoundElement,
  state,
  boundOk,
  onshapeOk,
  loadFailure,
  error,
  setLoadFailure,
  runLoad,
  mode,
  setModeManual,
  connectionsHref,
  logRef,
  pendingProposal,
  countdown,
  respondProposal,
  plan,
  planSteps,
  setPlanSteps,
  planAnswers,
  setPlanAnswers,
  approvePlan,
  tasks,
  prompt,
  setPrompt,
  send,
  composerHint,
}: CadReadyViewProps) {
  const editHref = onshapeEditHref(state?.openUrl || url);
  // Something to look at: a linked Part Studio, or a pasted document open in the viewer.
  const linked = boundOk || Boolean(editHref && state?.openUrl);
  // The assistant edits through Onshape's API, so it shows only when that is connected and there
  // is a document to work in. Before that there is one thing to do: link a document.
  const assistant = linked && onshapeOk;
  const docField = (
    <div className="cad-agent-docrow">
      <label className="cad-agent-doc">
        <span>Onshape document link</span>
        <input
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://cad.onshape.com/documents/…"
          onKeyDown={(event) => {
            if (event.key === "Enter") void bind();
          }}
        />
      </label>
      <Button
        variant={linked ? "secondary" : "primary"}
        type="button"
        disabled={!url.trim() || busy !== null}
        onClick={() => void bind()}
      >
        {busy === "bind" ? "Linking…" : linked ? "Change" : "Link document"}
      </Button>
    </div>
  );
  return (
    <PageMain className="module-page cad-module cad-agent">
      {cutoffCode ? <UsageCutoffBanner orgId={orgId} errorCode={cutoffCode} compact /> : null}

      {linked ? (
        <header className="cad-agent-bar">
          {docField}
          {listedElements.elements.length ? (
            <label className="cad-agent-doc">
              <span>Onshape tab</span>
              <select
                value={
                  listedElements.elements.some((element) => element.id === workingTabId)
                    ? workingTabId
                    : listedElements.elements.some((element) => element.id === boundElementId)
                      ? (boundElementId ?? "")
                      : ""
                }
                disabled={busy !== null}
                onChange={(event) => {
                  const next = realReturnedId(event.target.value);
                  if (next) void switchBoundElement(next);
                }}
              >
                {!listedElements.elements.some(
                  (element) => element.id === workingTabId || element.id === boundElementId,
                ) ? (
                  <option value="">Choose a listed tab</option>
                ) : null}
                {listedElements.elements.map((element) => (
                  <option key={element.id} value={element.id}>
                    {element.name || element.id} ({element.elementType || element.type})
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {/* Name the linked document: the first thing to check before the assistant edits geometry
              is that it is the right Part Studio. */}
          {boundOk ? (
            <p className="cad-agent-linked" title={state?.bound?.documentId ?? undefined}>
              Linked: {state?.bound?.documentName || "Part Studio"}
            </p>
          ) : null}
        </header>
      ) : null}
      {/* One Edit in Onshape (on the viewport) and no row of related links: the Build tabs already go there. */}

      {!state && loadFailure ? (
        (() => {
          const copy = loadFailureCopy(
            classifyLoadFailure({
              status: loadFailure.status,
              message: loadFailure.message,
              online: typeof navigator === "undefined" ? true : navigator.onLine,
            }),
            {
              nextPath:
                typeof window === "undefined"
                  ? null
                  : `${window.location.pathname}${window.location.search}`,
              message: loadFailure.message,
            },
          );
          return (
            <p className="cad-agent-error" role="alert">
              <strong>{copy.title}</strong> {copy.description}{" "}
              {copy.primary ? (
                <Button as="a" variant="primary" href={copy.primary.href}>
                  {copy.primary.label}
                </Button>
              ) : null}
              {copy.showRetry ? (
                <Button
                  variant="secondary"
                  type="button"
                  disabled={busy !== null}
                  onClick={() => {
                    setLoadFailure(null);
                    void runLoad();
                  }}
                >
                  Retry
                </Button>
              ) : null}
            </p>
          );
        })()
      ) : error ? (
        <p className="cad-agent-error">{error}</p>
      ) : null}

      {!linked ? (
        <section className="cad-agent-start" aria-labelledby="cad-start-title">
          <h1 id="cad-start-title">Link an Onshape document</h1>
          <p className="app-muted">
            Paste the link to a Part Studio or assembly. It opens here, and the CAD assistant can build parts in it
            once Onshape is connected for your team. New to CAD? <a href={withOrgHref("/cad/setup#frcdesign", orgId)}>Set up Onshape and the FRC parts library.</a>
          </p>
          {docField}
        </section>
      ) : (
      <div className={`cad-agent-workspace${assistant ? "" : " cad-agent-workspace--solo"}`}>
        {assistant ? (
        <aside className="cad-agent-chat">
          <div className="cad-agent-col-head">
            CAD assistant
            <div className="cad-mode-switch" role="group" aria-label="Agent mode">
              {(["simple", "plan", "multitask"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`cad-mode-btn${mode === option ? " active" : ""}`}
                  aria-pressed={mode === option}
                  disabled={busy !== null}
                  onClick={() => void setModeManual(option)}
                >
                  {MODE_LABELS[option]}
                </button>
              ))}
            </div>
          </div>
          <div className="cad-agent-log" ref={logRef}>
            {!state?.messages.length ? (
              <div className="cad-agent-hero">
                Describe the part or assembly in millimetres. The assistant builds real sketches, extrudes and mates
                that stay editable in Onshape.
                {mode === "plan"
                  ? " Plan first: it writes the steps and asks its questions before changing anything."
                  : mode === "multitask"
                    ? " Step by step: it splits the brief into a checklist and works through it in order."
                    : ""}
              </div>
            ) : (
              state.messages.map((item, index) => (
                <article key={`${item.role}-${index}`} className={`cad-agent-msg cad-agent-msg--${item.role}`}>
                  <b>{item.role === "user" ? "You" : item.role === "tool" ? "Onshape" : "Assistant"}</b>
                  <p>{item.text}</p>
                </article>
              ))
            )}

            {pendingProposal ? (
              <div className="cad-proposal-card" role="alert">
                <b>Switch to {MODE_LABELS[pendingProposal.mode]} mode?</b>
                <p>
                  {pendingProposal.reasons.length
                    ? pendingProposal.reasons.join(" ")
                    : "The agent thinks another mode fits this brief better."}
                </p>
                <p className="cad-proposal-count" aria-live="polite">
                  Continuing in {MODE_LABELS[mode]} mode in {countdown}s unless you choose.
                </p>
                <div className="cad-proposal-actions">
                  <Button variant="primary" type="button" disabled={busy !== null} onClick={() => void respondProposal(true)}>
                    Yes, switch
                  </Button>
                  <Button variant="secondary" type="button" disabled={busy !== null} onClick={() => void respondProposal(false)}>
                    No, stay in {MODE_LABELS[mode]}
                  </Button>
                </div>
              </div>
            ) : null}

            {mode === "plan" && plan ? (
              <div className="cad-plan-panel">
                <b>Build plan — review before anything runs in Onshape</b>
                <ol className="cad-plan-steps">
                  {planSteps.map((step, index) => (
                    <li key={`plan-step-${index}`}>
                      <input
                        value={step.title}
                        aria-label={`Step ${index + 1}`}
                        onChange={(event) =>
                          setPlanSteps((prev) =>
                            prev.map((item, i) => (i === index ? { ...item, title: event.target.value } : item)),
                          )
                        }
                      />
                      {step.detail ? <span className="cad-plan-detail">{step.detail}</span> : null}
                    </li>
                  ))}
                </ol>
                {plan.questions.length ? (
                  <div className="cad-plan-questions">
                    <b>Questions from the agent</b>
                    {plan.questions.map((question, index) => (
                      <label key={`plan-q-${index}`}>
                        <span>{question}</span>
                        <input
                          value={planAnswers[index] ?? ""}
                          placeholder="Answer in mm where relevant"
                          onChange={(event) =>
                            setPlanAnswers((prev) => prev.map((item, i) => (i === index ? event.target.value : item)))
                          }
                        />
                      </label>
                    ))}
                  </div>
                ) : null}
                <div className="cad-plan-actions">
                  <Button variant="primary" type="button" disabled={busy !== null} onClick={() => void approvePlan()}>
                    Approve &amp; build
                  </Button>
                  <span className="cad-agent-hint">Or send a message below to revise the plan.</span>
                </div>
              </div>
            ) : null}

            {tasks?.length ? (
              <div className="cad-task-list">
                <b>Sub-task checklist</b>
                <ul>
                  {tasks.map((task) => (
                    <li key={task.id} className={`cad-task cad-task--${task.status}`}>
                      <span className="cad-task-status">{TASK_STATUS_LABELS[task.status]}</span>
                      <span className="cad-task-title">{task.title}</span>
                      {task.note ? <span className="cad-task-note">{task.note}</span> : null}
                    </li>
                  ))}
                </ul>
                <p className="cad-agent-hint">
                  Sub-tasks run one at a time through a single Onshape session — multitask is decomposition and progress
                  tracking, not parallel writes.
                </p>
              </div>
            ) : null}

            <CadStepPane steps={state?.steps ?? []} />

            {busy === "chat" ? <p className="cad-agent-hint">Working in Onshape…</p> : null}
          </div>
          <div className="cad-agent-composer">
            <textarea
              aria-label="CAD brief"
              rows={3}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="e.g. build an 80×50×6 mm plate, or mate these two parts with a revolute joint."
              disabled={pendingProposal !== null}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  void send();
                }
              }}
            />
            <div className="cad-agent-composer-bar">
              <span>{pendingProposal ? "Answer the mode question above first" : composerHint}</span>
              <Button
                variant={mode === "plan" && plan ? "secondary" : "primary"}
                type="button"
                disabled={!prompt.trim() || busy !== null || pendingProposal !== null}
                onClick={() => void send()}
              >
                {busy === "chat" ? "Sending…" : "Send"}
              </Button>
            </div>
          </div>
        </aside>
        ) : null}

        <CadViewport pngBase64={state?.shadedPngBase64} openUrl={state?.openUrl || url} />
      </div>
      )}
      {linked && !onshapeOk ? (
        <p className="cad-agent-hint">
          The CAD assistant appears here once an owner or admin connects Onshape for your team in{" "}
          <a href={connectionsHref}>Onshape connections</a>.
        </p>
      ) : null}




      <CadToolsPanel tools={tools} />

      {boundOk ? (
        <CadPurchaseRequestPanel
          orgId={orgId}
          defaultTitle={`${state?.bound?.documentName || "CAD build"} parts`}
          defaultWhy={`Needed to manufacture or assemble the ${state?.bound?.documentName || "bound CAD"} design.`}
        />
      ) : null}

      <CadActivityPanel orgId={orgId} />
    </PageMain>
  );
}

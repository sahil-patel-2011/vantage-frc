"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { applyVoiceTranscriptToForm, isLayoutOnlyField, matchCapture, undoableScoutAction, type ScoutSchema } from "@vantage/scouting";
import { MatchActivityRecorder } from "./match-activity-recorder";
import { SCOUT_IDENTITY_LOCK_COPY } from "@vantage/scouting/identity";
import { fieldConfidenceHint, type FieldTrustSummary, type SchemaBudget } from "@vantage/scouting/trust";
import { MEDIA_ENABLED } from "../../lib/media-availability";
import { ActionMenu, EmptyState, PageHeader, Panel, Button, TextBlockSkeleton, askConfirm } from "../../components/ui";
import { ScoutingSharing } from "./scouting-sharing";
import { CopyShareLink } from "../../components/copy-share-link";
import { OfflineBanner } from "../../components/offline-banner";
import { PitTeamField, ScoutTargetChoices } from "./scout-target-by-hand";
import { VenueShortcutCheatsheet, type VenueShortcut } from "../../hooks/use-venue-shortcuts";
import { formatDraftSavedAgo, payloadHasDraftContent, scoutDraftStorageKey, rememberActiveScoutDraft } from "../../lib/scouting/draft-autosave";
import { robotStation, scoutContext } from "../../lib/scouting/scout-context";
import { excludedByLineup } from "../../lib/scouting/scheduled-stations";
import { hubHref } from "../../lib/nav/hubs";
import type { QuarantinedItem } from "../../lib/scout-offline";
import {
  formatScoutingMetric,
  scoutEventLabel,
  type ScoutingShellKind,
} from "../../lib/scouting/scouting-related";
import { ScoutingRelatedStrip } from "./scouting-chrome";
import { ScoutingAnswerField } from "./scouting-answer-field";
import { ScoutChoice } from "./scout-choice";
import { ScoutingLeadTools } from "./scouting-lead-tools";
import {
  conflictClosedReason,
  conflictFieldLabel,
  conflictScoutName,
  conflictTitle,
  conflictValueLabel,
} from "../../lib/scouting/conflict-label";
import { MyReports } from "./my-reports";
import {
  myReports,
  scoutRosterFor,
  type Bootstrap,
  type MyEntry,
  type ConflictCandidate,
  type OfficialFlag,
  type SaveReceipt,
  type ScoutTab,
} from "./scouting-model";
import { ScoutQuarantinePanel } from "./scouting-quarantine";
import ScoutVoiceNotesPanel from "./scout-voice-notes-panel";
import { availableMatchStages, fieldsForMatchStage, reachableMatchStage, SCOUT_STAGE_LABELS, type ScoutFormStage } from "../../lib/scouting/match-form-flow";
import { NextMatchCard } from "./next-match-card";
import { StationGate } from "./station-gate";
import { useAutomaticStation } from "./use-automatic-station";
import type { useStationCoverage } from "./use-station-coverage";
import { MatchFormControls, MatchTimer } from "./match-timer";
import { ScoutSaveConfirmation } from "./scout-save-confirmation";
import { focusInvalidScoutField } from "./scouting-form-focus";
import { ScoutViewSwitcher } from "./scout-view-switcher";
import "./match-mode.css";
import "./scout-flow.css";
import "./scouting-workspace.css";

// Tabs most scouts never open load on first visit: team profiles, the trust checks (zod schemas)
// and the QR handoff (jsQR + qrcode) were most of the scouting page's first-load JavaScript.
// The handoff is still fetched right after load (useWarmHandoffPanel) so it works offline.
const tabLoading = () => (
  <div aria-busy="true">
    <TextBlockSkeleton lines={4} />
  </div>
);
const ScoutingTeamProfiles = dynamic(
  () => import("./scouting-team-profiles").then((mod) => mod.ScoutingTeamProfiles),
  { loading: tabLoading },
);
const ScoutingTrustPanel = dynamic(() => import("./scouting-trust-panel"), { loading: tabLoading });
const loadHandoffPanel = () => import("./scout-handoff-panel");
const ScoutHandoffPanel = dynamic(loadHandoffPanel, { loading: tabLoading });

/**
 * QR handoff is for phones with no signal, when a chunk fetched on first tap could never arrive.
 * Fetch it once the page is idle instead: out of the first load, but downloaded (and kept by the
 * service worker's asset cache) while the phone still has a connection.
 */
function useWarmHandoffPanel() {
  useEffect(() => {
    const warm = () => void loadHandoffPanel().catch(() => undefined);
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(id);
  }, []);
}
import { PitProgress } from "./pit-progress";
import { ScoutActionHistoryView } from "./scout-action-history";
import { issueForField } from "../../lib/scouting/invalid-fields";
import { sentenceCase } from "../../lib/ui/sentence-case";

const CONFIDENCE_OPTIONS = [
  { value: "high", label: "Sure" },
  { value: "normal", label: "OK" },
  { value: "low", label: "Guessing" },
];
const NO_FLAGS: OfficialFlag[] = [];

/** Smooth unless the phone asks for less motion. */
function smoothOrInstant(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

type MatchOption = {
  matchKey: string;
  teamKey: string;
  label: string;
  /** One of yours. Sorted first and marked; never a restriction. */
  assigned?: boolean;
};

export type ScoutingReadyViewProps = {
  orgId: string;
  embedded: boolean;
  online: boolean;
  fromCache: boolean;
  refreshingReports: boolean;
  syncState: "idle" | "syncing" | "degraded";
  counts: { entries: number; media: number; quarantined: number };
  offlineDetail: string | undefined;
  quarantine: QuarantinedItem[];
  shell: ScoutingShellKind;
  tab: ScoutTab;
  type: "match" | "pit";
  data: Bootstrap | null;
  schema: ScoutSchema | undefined;
  formFields: ScoutSchema["definition"]["fields"];
  validationIssues?: string[];
  schemaBudget: SchemaBudget | null;
  matchOptions: MatchOption[];
  matchKey: string;
  teamKey: string;
  payload: Record<string, unknown>;
  stations: ReturnType<typeof useStationCoverage>;
  suggested: boolean;
  setSuggested: (suggested: boolean) => void;
  returnToStations: () => void;
  deviceReports: MyEntry[];
  confidence: "high" | "normal" | "low";
  entryClientId: string;
  askToEdit: boolean;
  draftSavedAt: string | null;
  draftDirty: boolean;
  flagsByField: Map<string, OfficialFlag[]>;
  trustByField: Map<string, FieldTrustSummary>;
  liveConflicts: OfficialFlag[];
  conflicts: Array<Record<string, unknown>>;
  selectedWinners: Record<string, string>;
  message: string;
  saving: boolean;
  /** "Uploaded 1 entry" — shown by the queue count, not under Save. */
  syncNote: string | null;
  saveReceipt: SaveReceipt | null;
  /** Put the entry just saved back in the form. */
  fixLastSave?: () => void;
  /** Open one of your reports in the form to correct it. */
  editMyReport?: (report: MyEntry) => void;
  /** Only answers the scout typed make a draft; a loaded report or carried answers do not. */
  userEdited?: boolean;
  trust: { fieldTrust: FieldTrustSummary[]; leaderboard: Array<{
    userId: string;
    name: string;
    entries: number;
    checks: number;
    matches: number;
    conflicts: number;
    accuracy: number | null;
  }> } | null;
  cheatOpen: boolean;
  shortcuts: VenueShortcut[];
  setCheatOpen: (open: boolean) => void;
  setMatchKey: (key: string) => void;
  setTeamKey: (key: string) => void;
  setPayload: Dispatch<SetStateAction<Record<string, unknown>>>;
  setConfidence: (value: "high" | "normal" | "low") => void;
  setSource: (value: "manual" | "voice") => void;
  setSelectedWinners: Dispatch<SetStateAction<Record<string, string>>>;
  setSaveReceipt: (receipt: SaveReceipt | null) => void;
  onTabChange: (id: string) => void;
  onUndo?: () => void;
  sync: () => Promise<void> | void;
  retryQuarantineItem: (clientId: string) => Promise<void> | void;
  discardQuarantineItem: (clientId: string) => Promise<void> | void;
  createStarterForms: () => Promise<void> | void;
  creatingStarterForms?: boolean;
  refreshCounts: () => Promise<void> | void;
  loadConflicts: () => Promise<void> | void;
  reviewConflict: (id: string, status: "resolved" | "dismissed") => Promise<void> | void;
  attachMedia: (file: File, options?: { fieldKey?: string; tags?: string[] }) => Promise<string | null>;
  cancelReport: () => void;
  submit: () => Promise<void> | void;
  setMessage: (message: string) => void;
};

export function ScoutingReadyView({
  orgId,
  embedded,
  online,
  fromCache,
  refreshingReports,
  syncState,
  counts,
  offlineDetail,
  quarantine,
  shell,
  tab,
  type,
  data,
  schema,
  formFields,
  schemaBudget,
  matchOptions,
  matchKey,
  teamKey,
  payload,
  stations,
  suggested,
  setSuggested,
  returnToStations,
  deviceReports,
  confidence,
  entryClientId,
  askToEdit,
  draftSavedAt,
  draftDirty,
  validationIssues = [],
  flagsByField,
  trustByField,
  liveConflicts,
  conflicts,
  selectedWinners,
  message,
  saving,
  syncNote,
  saveReceipt,
  fixLastSave,
  editMyReport,
  userEdited = true,
  trust,
  cheatOpen,
  shortcuts,
  setCheatOpen,
  setMatchKey,
  setTeamKey,
  setPayload,
  setConfidence,
  setSource,
  setSelectedWinners,
  setSaveReceipt,
  onTabChange,
  onUndo,
  sync,
  retryQuarantineItem,
  discardQuarantineItem,
  createStarterForms,
  creatingStarterForms = false,
  refreshCounts,
  loadConflicts,
  reviewConflict,
  attachMedia,
  cancelReport,
  submit,
  setMessage,
}: ScoutingReadyViewProps) {
  useWarmHandoffPanel();
  const context =
    type === "match" ? scoutContext({ matches: data?.matches ?? [], matchKey, teamKey }) : null;
  const canSave = Boolean(schema) && (type === "match" ? Boolean(matchKey && teamKey) : Boolean(teamKey));
  const directHandoff = counts.entries > 0 && (!online || syncState === "degraded");
  // What the card counts as scouted. The server list only refreshes on reload,
  // so after Save the card still thought the match just saved was next, and
  // showed "Back to next" on the match Save had moved to.
  // Every robot the team has scouted at the event (not only the latest 30 entries), plus this phone's saves.
  const scouted = stations.coverage.occupiedTargets;
  const pitRoster = useMemo(() => scoutRosterFor(data), [data]);
  const mine = useMemo(() => myReports(data, deviceReports).filter(report => report.type === type), [data, deviceReports, type]);
  // Don't offer a fresh blank entry while the cached copy says this scout
  // already reported this robot. An unfinished local draft stays editable.
  const checkingCorrection = refreshingReports && !userEdited && !draftSavedAt && type === "match" && mine.some(
    row => row.clientId && row.matchKey === matchKey && row.teamKey.toLowerCase() === teamKey.toLowerCase(),
  );
  const watched = useMemo(() => new Set(mine.flatMap(report => report.type === "match" && report.matchKey ? [report.matchKey] : [])), [mine]);
  const formStartRef = useRef<HTMLSpanElement | null>(null);
  const stages = useMemo(() => availableMatchStages(formFields), [formFields]);
  const firstStage = stages[0] ?? "review";
  const [selectedStage, setStage] = useState<ScoutFormStage>(firstStage);
  const stage = reachableMatchStage(selectedStage, stages);
  const initialStage = useRef(firstStage);
  initialStage.current = firstStage;
  useEffect(() => { setStage(initialStage.current); }, [type, matchKey, teamKey, schema?.id]);
  const focusFields = useRef(formFields);
  focusFields.current = formFields;
  useEffect(() => {
    if (!validationIssues.length || type !== "match") return;
    setStage("review");
    const frame = requestAnimationFrame(() => focusInvalidScoutField(focusFields.current, validationIssues));
    return () => cancelAnimationFrame(frame);
  }, [validationIssues, type]);
  const collecting = type === "match" && Boolean(context) && stage !== "all" && stage !== "review";
  const activeFields = type === "match" && context ? fieldsForMatchStage(formFields, stage) : formFields;
  const undo = undoableScoutAction(payload);
  const scrollToFormPending = useRef(false);

  // While a robot's form is open, a phone gives it the whole screen: the floating tab bar sat
  // on its + buttons and Save (soft-ui.css hides the bar under this class). The picker keeps it.
  const formOpen = Boolean(context) && !suggested;
  useEffect(() => {
    document.body.classList.toggle("is-scouting-form", formOpen);
    return () => document.body.classList.remove("is-scouting-form");
  }, [formOpen]);

  // Tapping a robot tile used to only outline the tile; the form it opened
  // started about 1,300px further down, under the match list, the typed-team
  // box and a card of focus buttons. Now the tap is the start of the form.
  const scrollToForm = useCallback(() => {
    // Keep the first tap target still when the scout moves straight into counting.
    formStartRef.current?.scrollIntoView({ behavior: "instant", block: "start" });
  }, []);
  const pickRobot = useCallback(
    (nextMatch: string, nextTeam: string) => {
      setSuggested(false);
      if (nextMatch === matchKey && nextTeam === teamKey) {
        scrollToForm();
        return;
      }
      // The bar and anchor render with the new pick; scroll once they exist.
      scrollToFormPending.current = true;
      setMatchKey(nextMatch);
      setTeamKey(nextTeam);
    },
    [matchKey, teamKey, scrollToForm, setMatchKey, setTeamKey, setSuggested],
  );
  useLayoutEffect(() => {
    if (!scrollToFormPending.current) return;
    scrollToFormPending.current = false;
    scrollToForm();
  }, [matchKey, teamKey, scrollToForm]);

  const selectedMatch = data?.matches?.find(match => match.matchKey === matchKey);
  const automatic = useAutomaticStation({
    matches: data?.matches ?? [], assignments: data?.assignments ?? [], coverage: stations.coverage,
    ownTeamKey: data?.teamNumber ? `frc${data.teamNumber}` : null,
    select: next => pickRobot(next.matchKey, next.teamKey), close: returnToStations,
  });
  const stopAutomatic = automatic.stop;
  useEffect(() => { stopAutomatic(); }, [tab, data?.eventKey, data?.scoutIdentity?.userId, stopAutomatic]);
  function pickManually(match: string, team: string) { automatic.clear(); pickRobot(match, team); }

  const backToPicker = useCallback(() => {
    document
      .getElementById("scout-robot-picker")
      ?.scrollIntoView({ behavior: smoothOrInstant(), block: "start" });
  }, []);

  // After Save the scout is at the bottom of a cleared form. Take them to the
  // confirmation, which sits directly over the next robot to tap.
  const savedAt = saveReceipt?.savedAt;
  useEffect(() => {
    if (!savedAt) return;
    window.requestAnimationFrame(() => {
      document
        .getElementById("scout-save-confirmation")
        ?.scrollIntoView({ behavior: smoothOrInstant(), block: "start" });
    });
  }, [savedAt]);

// Inside the Competition hub there is already a <main>; one landmark, not two nested.
const Root = embedded ? "section" : "main";
return (
  <Root className={`module-page scout-page${embedded ? " is-embedded" : ""}`}>
    {embedded ? null : (
    <PageHeader
      breadcrumbs="Competition / Scouting"
      title="Scouting"
      description="Reports save on this phone first and send themselves when you have signal."
    >
      <div className="scout-header-meta">
        <ScoutingRelatedStrip orgId={orgId} />
        <CopyShareLink orgId={orgId} />
        <Button variant="secondary" type="button" onClick={() => window.print()}>
          Print
        </Button>
      </div>
    </PageHeader>
    )}

    {/*
      Which event, whether we are online, and how much is still waiting to
      leave this phone are one question — "can I record right now, and is my
      work safe?" — so they share one line.

      They used to be two bands: a right-aligned pill with a Sync button, and
      below it an 86px card holding the event key and the sentence "Forms and
      assignments are cached on this device." On a 390×844 phone that pair cost
      144px of the 807px of chrome standing between a scout and the first form
      field. The sentence is also reassurance rather than information — the
      queue count says the same thing and says it with a number.
    */}
    <div className="scout-status-bar">
      {scoutEventLabel({ eventName: data?.eventName, eventKey: data?.eventKey }) ? (
        <strong className="scout-status-event">
          {scoutEventLabel({ eventName: data?.eventName, eventKey: data?.eventKey })}
        </strong>
      ) : null}
      {!embedded ? <span className={`scout-sync-pill ${online ? "online" : "offline"}`}>
        {online ? "Online" : "Offline"} · {formatScoutingMetric(counts.entries, true)} queued
        {embedded || counts.media === 0 ? null : <> · {formatScoutingMetric(counts.media, true)} files</>}
      </span> : null}
      {/* Saving already sends an entry when there is signal. The button is for
          the moment something is actually waiting to go. */}
      {!embedded && (counts.entries + counts.media > 0 || syncState === "degraded") ? (
        <Button variant="secondary" type="button" onClick={() => void sync()}>
          Sync now
        </Button>
      ) : null}
      {/* No signal here, a teammate has some: hand the entries over by QR. It lives beside the
          queue count because it answers the same question, not as a tab of its own. */}
      {directHandoff && tab !== "handoff" ? (
        <button type="button" className="scout-task-link" onClick={() => onTabChange("handoff")}>QR handoff</button>
      ) : null}
      {syncNote ? (
        <span className="scout-sync-note" role="status">
          {syncNote}
        </span>
      ) : null}
    </div>
    <VenueShortcutCheatsheet open={cheatOpen} onClose={() => setCheatOpen(false)} shortcuts={shortcuts} />

    <OfflineBanner
      feature="Scouting"
      fromCache={fromCache}
      force={online && syncState !== "idle" && counts.entries + counts.media > 0}
      variant={syncState === "degraded" ? "degraded" : syncState === "syncing" ? "syncing" : "offline"}
      detail={offlineDetail}
    />

    <ScoutQuarantinePanel
      items={quarantine}
      onRetry={(clientId) => void retryQuarantineItem(clientId)}
      onDiscard={(clientId) => void discardQuarantineItem(clientId)}
    />

    {shell === "empty" && tab !== "conflicts" && tab !== "handoff" && tab !== "trust" && tab !== "teams" ? (
      <>
        <EmptyState
          soft
          className="scout-shell-empty"
          badge="Forms required"
          badgeTone="setup"
          title={`No ${type} scouting form yet`}
          description={
            data?.canManageSchemas
              ? "Create starter match and pit forms for this season, or build a custom form and publish it."
              : // A student's job is to scout, not to design the form: say who sets it up and
                // that it will appear right here.
                `Your team hasn't published a ${type} scouting form yet. Ask a mentor or team lead to publish one — it shows up here as soon as they do.`
          }
        >
          {data?.canManageSchemas ? (
            <Button variant="primary" type="button" disabled={creatingStarterForms || !online} onClick={() => void createStarterForms()}>
              {creatingStarterForms ? "Creating…" : "Create starter forms"}
            </Button>
          ) : (
            <Button as="a" variant="primary" href={hubHref("/team", "messages", orgId)}>
              Message your team
            </Button>
          )}
          {data?.canManageSchemas && !online ? <p className="app-muted">Connect to create starter forms.</p> : null}
        </EmptyState>
      </>
    ) : null}

    <ScoutViewSwitcher
      tab={tab}
      onChange={onTabChange}
      orgId={orgId}
      embedded={embedded}
      directHandoff={directHandoff}
      eventKey={data?.eventKey ?? null}
      lead={Boolean(data?.canManageSchemas)}
    />
    {tab === "teams" || tab === "trust" ? <ScoutingSharing key={orgId} orgId={orgId} /> : null}

    {tab === "teams" ? (
      /* The one screen that answers what the scouting was *for*. Everything
         else under this strip is about the process — coverage, conflicts,
         trust — and a team could finish a weekend able to say "94% covered"
         and unable to say which robot to pick. */
      <ScoutingTeamProfiles orgId={orgId} eventKey={data?.eventKey ?? null} />
    ) : tab === "trust" ? (
      <ScoutingTrustPanel orgId={orgId} eventKey={data?.eventKey ?? null} />
    ) : tab === "handoff" ? (
      <ScoutHandoffPanel
        orgId={orgId}
        eventKey={data?.eventKey ?? null}
        schemaId={schema?.id ?? null}
        entryType={type === "pit" ? "pit" : "match"}
        onSynced={() => {
          void refreshCounts();
          void sync();
        }}
        onMessage={setMessage}
      />
    ) : tab === "conflicts" ? (
      <Panel className="scout-conflicts-panel">
        <header className="scout-conflicts-heading">
          <div>
            <h2>Which scout was right?</h2>
            <p className="app-muted">
              Pick the winning entry for each field conflict. Coaches resolve; every decision is audited.
            </p>
          </div>
          <Button variant="secondary" type="button" onClick={() => void loadConflicts()}>
            Refresh
          </Button>
        </header>
        {conflicts.length === 0 ? (
          <p className="app-muted">
            No disagreements for this event yet. They appear when two scouts submit overlapping fields.
          </p>
        ) : (
          <ul className="scout-conflict-list">
            {conflicts.map((conflict) => {
              const id = String(conflict.id);
              const status = String(conflict.status);
              const candidates = (Array.isArray(conflict.candidates)
                ? conflict.candidates
                : []) as ConflictCandidate[];
              const selected = selectedWinners[id];
              const selectedCandidate = candidates.find((c) => c.entryId === selected);
              const audit = (Array.isArray(conflict.audit) ? conflict.audit : []) as Array<{
                id: string;
                action: string;
                actorName: string;
                createdAt: string;
              }>;
              return (
                <li key={id} className={`scout-conflict-card status-${status}`}>
                  <div className="scout-conflict-meta">
                    <strong>{conflictTitle(conflict.matchKey, conflict.teamKey)}</strong>
                    <span className="app-badge">
                      {conflictFieldLabel(
                        conflict.fieldKey,
                        data?.schemas.find((item) => item.type === "match")?.definition.fields,
                      )}
                    </span>
                    <span className={`scout-conflict-status ${status}`}>{sentenceCase(status)}</span>
                  </div>
                  {status === "open" ? (
                    <>
                      <p className="scout-conflict-prompt">Who got this field right?</p>
                      <div className="scout-winner-grid" role="radiogroup" aria-label="Which scout was right">
                        {candidates.map((candidate) => {
                          const active = selected === candidate.entryId;
                          return (
                            <button
                              key={candidate.entryId}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className={`scout-winner-option${active ? " selected" : ""}`}
                              onClick={() =>
                                setSelectedWinners((prev) => ({ ...prev, [id]: candidate.entryId }))
                              }
                            >
                              <em>{conflictScoutName(candidate.scoutName)}</em>
                              <strong>{conflictValueLabel(candidate.value)}</strong>
                              <small>{active ? "Selected as right" : "Tap if this scout was right"}</small>
                            </button>
                          );
                        })}
                      </div>
                      {!candidates.length ? (
                        <p className="app-muted">Entry candidates load after refresh.</p>
                      ) : null}
                      <div className="scout-conflict-actions">
                        <Button variant="secondary" type="button" disabled={!selected} onClick={() => void reviewConflict(id, "resolved")}>
                          {selectedCandidate
                            ? `${conflictScoutName(selectedCandidate.scoutName)} was right`
                            : "Pick a scout"}
                        </Button>
                        <Button variant="secondary" type="button" onClick={() => void reviewConflict(id, "dismissed")}>
                          Dismiss
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="scout-conflict-resolved">
                      <p>
                        {conflict.winningScoutName
                          ? `${String(conflict.winningScoutName)} was right`
                          : conflictClosedReason(conflict.resolution, status)}
                      </p>
                      <small className="app-muted">
                        {conflict.reviewedByName
                          ? `Reviewed by ${String(conflict.reviewedByName)}`
                          : "Reviewed"}
                        {conflict.reviewedAt
                          ? ` · ${new Date(String(conflict.reviewedAt)).toLocaleString()}`
                          : ""}
                      </small>
                    </div>
                  )}
                  {audit.length ? (
                    <details className="scout-conflict-audit">
                      <summary data-disclosure>Audit trail ({audit.length})</summary>
                      <ol>
                        {audit.map((event) => (
                          <li key={event.id}>
                            <strong>{event.action}</strong>
                            <span>
                              {event.actorName} · {new Date(event.createdAt).toLocaleString()}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    ) : (
      <div className="scout-workbench">
        <Panel as="section" className="scout-form-panel">
          <header className="scout-form-heading">
            <div>
              <h2>{schema?.definition.title ?? `No ${type} form`}</h2>
              {/* Whose name goes on the entry, as one quiet line. It was a
                  boxed "SCOUTING AS" card between the title and the robots. */}
              <p
                className="scout-identity-line"
                title={`${SCOUT_IDENTITY_LOCK_COPY.title}. ${SCOUT_IDENTITY_LOCK_COPY.detail}`}
              >
                {SCOUT_IDENTITY_LOCK_COPY.eyebrow}{" "}
                <strong>{data?.scoutIdentity?.displayName ?? "you"}</strong>
              </p>
              {/* "Primary action: fill the form, then save." used to sit here.
                  It told someone looking at a form that the thing to do was
                  fill in the form, in the vocabulary of a design review, and
                  it cost a line above the first field on a phone. */}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              {(userEdited && payloadHasDraftContent(payload)) || draftSavedAt ? (
                <span
                  className={`scout-draft-chip ${draftDirty ? "dirty" : draftSavedAt ? "saved" : ""}`}
                  role="status"
                  aria-live="polite"
                >
                  {draftDirty ? "Unsaved changes" : formatDraftSavedAgo(draftSavedAt)}
                </span>
              ) : null}
              {/* The form's version number ("V1") meant nothing to a scout; the
                  form builder and the entry viewer still show it. */}
            </div>
          </header>

          {schemaBudget && schemaBudget.status !== "healthy" ? (
            <p className={`scout-budget-banner ${schemaBudget.status}`} role="status">
              {schemaBudget.message}
            </p>
          ) : null}

          {saveReceipt?.entryType === type ? (
            <ScoutSaveConfirmation receipt={saveReceipt} onDismiss={() => setSaveReceipt(null)} onFix={fixLastSave} />
          ) : null}

          <div className="scout-recording-layout">
          <div className="scout-target-panel">
          {type === "match" ? (
            <div id="scout-robot-picker" className="scout-robot-picker">
              {/* Scouting is not assignment-gated. The list is a convenience:
                  your matches first, then every other robot on the schedule,
                  and a typed team number for anything not on it at all. */}
              {data?.matches?.length ? (
                <NextMatchCard
                  matches={data.matches}
                  watched={watched}
                  coverage={stations.coverage}
                  scouted={scouted}
                  assignments={data.assignments ?? []}
                  matchKey={matchKey}
                  teamKey={teamKey}
                  onPick={pickManually}
                  onAutomaticPick={schema && stations.localReady ? automatic.start : undefined}
                  suggested={suggested}
                  ownTeamNumber={data?.teamNumber}
                />
              ) : null}
              {data?.matches?.length ? (
                // With the robot tiles on screen, the full list and the typed
                // team are the exception. Open, they put about 300px between
                // the tile a scout just tapped and the form it opens.
                <details className="scout-other-target">
                  <summary data-disclosure>Another match, or a team that isn’t listed</summary>
                  <ScoutTargetChoices
                    coverage={stations.coverage}
                    matchOptions={matchOptions}
                    hasSchedule
                    eventKey={data?.eventKey ?? ""}
                    matchKey={matchKey}
                    teamKey={teamKey}
                    onPick={pickManually}
                  />
                </details>
              ) : (
                <ScoutTargetChoices
                  coverage={stations.coverage}
                  matchOptions={matchOptions}
                  hasSchedule={false}
                  eventKey={data?.eventKey ?? ""}
                  matchKey={matchKey}
                  teamKey={teamKey}
                  onPick={pickManually}
                />
              )}
            </div>
          ) : (
            <>
              <PitProgress
                orgId={orgId}
                eventKey={data?.eventKey ?? ""}
                teamKey={teamKey}
                onTeamKey={setTeamKey}
                savedTeamKey={saveReceipt?.entryType === "pit" ? saveReceipt.teamKey : null}
                ownTeamNumber={data?.teamNumber ?? null}
                initialRoster={pitRoster}
                fallback={<PitTeamField teamKey={teamKey} onTeamKey={setTeamKey} />}
              />
            </>
          )}
          </div>
          <div className="scout-answers">
          <span id="scout-form-start" className="scout-form-start" ref={formStartRef} aria-hidden="true" />
          {type === "match" && automatic.notice ? <p role="status">{automatic.notice}</p> : null}
          {checkingCorrection ? <p role="status">Checking your latest report before editing…</p> : <StationGate key={data?.scoutIdentity?.userId} userId={data?.scoutIdentity?.userId} enabled={type === "match" && canSave} ready={stations.localReady}
            suggested={suggested}
            onAutomaticResult={automatic.resultFor(matchKey, teamKey)}
            askToEdit={askToEdit}
            lineupMismatch={selectedMatch && excludedByLineup(selectedMatch, teamKey)}
            orgId={orgId} eventKey={data?.eventKey ?? ""} matchKey={matchKey} teamKey={teamKey}
            online={online} state={stations.coverage.state(matchKey, teamKey)}
            correctionId={mine.some(row => row.clientId === entryClientId && row.matchKey === matchKey && row.teamKey.toLowerCase() === teamKey.toLowerCase()) ? entryClientId : null}
            onBack={() => { returnToStations(); backToPicker(); }}>

          {!canSave ? <div className="scout-awaiting-robot">
            <span className="scout-context-eyebrow">{type === "match" ? "Match scouting" : "Pit visit"}</span>
            <h3>Choose a robot to begin</h3>
            <p>{type === "match" ? "Pick its alliance station, or enter a team and match. Your answers save on this device first." : "Tap an unvisited team or type its number. Record what the team tells you and what you can verify."}</p>
          </div> : null}

          {type === "match" && context ? (
            <>
              {/* Where "Scout team 1323" lands. The bar under it sticks to the
                  top while the form scrolls, so the robot being counted, and
                  the match clock, stay in sight the whole way down. */}
              <div className="scout-context-bar" role="group" aria-label="Robot you are scouting">
                <div className="scout-context-line">
                  <p>
                    <span className="scout-context-eyebrow">Scouting</span>{" "}
                    <strong>{context.teamNumber}</strong>
                    {context.matchLabel ? <> · {context.matchLabel}</> : null}
                    {context.stationLabel ? <span className="scout-context-station"> · {context.stationLabel}</span> : null}
                  </p>
                  <ActionMenu
                    overflowOnly
                    tone="row"
                    label={`Report for team ${context.teamNumber}`}
                    overflowLabel="Options"
                    triggerTestId="scout-report-more"
                    actions={[{
                      id: "robot", label: "Change robot", onClick: () => { automatic.clear(); returnToStations(); backToPicker(); },
                    }, {
                      id: "quick", label: "Quick mode",
                      href: `/scout/match?${new URLSearchParams({ orgId, eventKey: data?.eventKey ?? "", matchKey, teamKey })}`,
                    }, {
                      id: "discard",
                      label: "Discard this report",
                      intent: "destructive",
                      confirmsItself: true,
                      disabled: saving,
                      onClick: cancelReport,
                    }]}
                  />
                </div>
                {formFields.length ? (
                  <MatchTimer fields={formFields} stage={stage} onStageChange={setStage} showControls={false}
                    resetDisabled={Boolean(matchCapture(payload))}
                    onPhaseChange={phase => {
                      if (phase === "pre") return;
                      setStage(current => current === "review" ? current : reachableMatchStage(phase === "done" ? "review" : phase === "transition" ? "auto" : phase, stages));
                    }}
                    resetKey={`${matchKey}|${teamKey}`}
                    seasonYear={data?.eventKey ? Number(data.eventKey.slice(0,4)) : schema?.year ?? null}
                    storageKey={scoutDraftStorageKey({ userId: data?.scoutIdentity?.userId, orgId, eventKey: data?.eventKey ?? "", entryType: "match", matchKey, teamKey })}
                    onStarted={() => {
                      const userId = data?.scoutIdentity?.userId;
                      const eventKey = data?.eventKey;
                      const key = scoutDraftStorageKey({ userId, orgId, eventKey: eventKey ?? "", entryType: "match", matchKey, teamKey });
                      if (userId && eventKey && key) rememberActiveScoutDraft({ userId, orgId, eventKey }, { key, type: "match", matchKey, teamKey });
                    }} />
                ) : null}
              </div>
              <MatchFormControls stage={stage} stages={stages} onStageChange={setStage} undoButton={onUndo ? <button type="button" disabled={!undo} onClick={onUndo} title={undo ? `Undo ${undo.changes.map(change => formFields.find(field => field.key === change.field)?.label ?? change.field).join(", ")}` : "Nothing to undo"}>Undo last answer</button> : null} />
            </>
          ) : null}

          {type === "match" && context ? <div className="scout-stage-heading"><h3>{SCOUT_STAGE_LABELS[stage]}</h3><p>{collecting ? "The form follows the match clock. Switch phase to correct an earlier answer." : "Record what you observed. Leave answers you couldn't see blank."}</p></div> : null}
          {type === "match" && context && Number(data?.eventKey?.slice(0, 4) ?? schema?.year) === 2026 ? <MatchActivityRecorder key={`${matchKey}|${teamKey}`} payload={payload} setPayload={setPayload} alliance={robotStation(data?.matches.find(match => match.matchKey === matchKey), teamKey)?.alliance ?? null} storageKey={scoutDraftStorageKey({ userId: data?.scoutIdentity?.userId, orgId, eventKey: data?.eventKey ?? "", entryType: "match", matchKey, teamKey })} /> : null}

          {liveConflicts.length ? (
            <div className="scout-official-flags" role="status">
              <strong>Live official checks</strong>
              <ul>
                {liveConflicts.map((flag) => (
                  <li
                    key={`${flag.fieldKey}-${flag.officialSource}-${flag.status}`}
                    data-status={flag.status}
                    data-soft={flag.soft ? "true" : "false"}
                  >
                    <b>{conflictFieldLabel(flag.fieldKey, formFields)}</b>
                    <span>{flag.detail}</span>
                    {flag.status === "conflict" ? (
                      <small>
                        Scout {conflictValueLabel(flag.scoutValue)} · Official {conflictValueLabel(flag.officialValue)}
                      </small>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="scout-answer-fields">
          {(teamKey && (type === "pit" || matchKey) ? activeFields : []).filter((field) => MEDIA_ENABLED || (field.type !== "robot_image" && field.widget !== "robot_image")).map((field) => (
            <ScoutingAnswerField
              key={`${type}:${matchKey}:${teamKey}:${field.key}`}
              anchorId={`scout-field-${encodeURIComponent(field.key)}`}
              field={field}
              value={payload[field.key]}
              error={issueForField(formFields, field, validationIssues)}
              flags={flagsByField.get(field.key) ?? NO_FLAGS}
              historyHint={fieldConfidenceHint(trustByField.get(field.key))}
              disagreementRate={trustByField.get(field.key)?.disagreementRate ?? null}
              orgId={orgId}
              setPayload={setPayload}
              attachMedia={field.type === "robot_image" || field.widget === "robot_image" ? attachMedia : undefined}
            />
          ))}
          </div>

          {/* Stored as high / normal / low; a "Guessing" entry counts for less
              when the team's numbers are added up. */}
          <div hidden={collecting || !canSave}><ScoutChoice
            label="How sure are you?"
            options={CONFIDENCE_OPTIONS}
            value={confidence}
            allowClear={false}
            onChange={(next) => {
              if (next === "high" || next === "normal" || next === "low") setConfidence(next);
            }}
          />

          </div>
          {MEDIA_ENABLED ? <ScoutVoiceNotesPanel
            orgId={orgId}
            eventKey={data?.eventKey ?? ""}
            matchKey={matchKey}
            teamKey={teamKey}
            entryType={type}
            pendingEntryClientId={entryClientId}
            formFields={formFields
              .filter(
                (field) =>
                  field.type !== "robot_image" &&
                  field.widget !== "robot_image" &&
                  // Section headers hold no answer, so a transcript has nowhere to land.
                  !isLayoutOnlyField(field),
              )
              .map((field) => ({ key: field.key, label: field.label }))}
            onApplyToForm={(transcript, fieldKey) => {
              if (!schema) return;
              setSource("voice");
              setPayload((current) =>
                applyVoiceTranscriptToForm(schema.definition, current, transcript, {
                  fieldKey,
                }).payload,
              );
            }}
            onStatus={setMessage}
            onQueuedMedia={() => {
              void refreshCounts();
              void sync();
            }}
          /> : null}

          {MEDIA_ENABLED && type === "pit" ? (
            <label className="scout-media">
              Queue pit photo/video
              <input
                type="file"
                accept="image/*,video/*"
                onChange={(event) => event.target.files?.[0] && void attachMedia(event.target.files[0])}
              />
            </label>
          ) : null}

          {/* No save bar until there is a robot to save against: with no robot there are no
              questions on screen, and "Choose a robot to begin" above already says what to do.
              It used to be a disabled grey bar whose label was the instruction. Save is the only
              button in the bar; discarding the report is a quiet link below it, out of the thumb's
              path. */}
          {canSave ? (
            <div className="scout-report-actions">
              <Button
                variant="primary"
                type="button"
                className="scout-save-button"
                disabled={saving}
                onClick={async () => {
                  // Saving at "AUTO 0:02" is allowed, after a question: a sheet with both answers
                  // spelled out, not a Save button whose label changes to ask for a second tap.
                  if (document.documentElement.dataset.scoutTimer === "running") {
                    const saveNow = await askConfirm({
                      title: "The match clock is still running",
                      body: "Save now if the match is over. Keep counting if the robot is still playing.",
                      confirmLabel: "Save now",
                      cancelLabel: "Keep counting",
                      tone: "neutral",
                    });
                    if (!saveNow) return;
                  }
                  void submit();
                }}
              >
                {saving ? "Saving on this device…" : online ? `Save this ${type}` : "Save on this phone"}
              </Button>
            </div>
          ) : null}
          {canSave && type !== "match" ? (
            <p className="scout-discard-row">
              <Button variant="ghost" tone="danger" size="sm" type="button" disabled={saving} onClick={cancelReport}>
                Discard this report
              </Button>
            </p>
          ) : null}
          <ScoutActionHistoryView payload={payload} labels={Object.fromEntries(formFields.map((field) => [field.key, field.label]))} />
          </StationGate>}
          {message ? (
            <p className="form-message" role="status">
              {message}
            </p>
          ) : null}
          {editMyReport ? (
            <MyReports reports={mine} pendingCount={counts.entries} refreshing={refreshingReports} onEdit={editMyReport} />
          ) : null}
          </div>
          </div>
        </Panel>

        <ScoutingLeadTools
          orgId={orgId}
          data={data}
          trust={trust}
          sync={sync}
        />
      </div>
    )}
  </Root>
);
}

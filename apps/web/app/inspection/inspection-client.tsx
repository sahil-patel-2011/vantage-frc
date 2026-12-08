"use client";

import { staleCopyNotice, staleCopyProps } from "../../lib/ui/stale-copy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OfflineBanner } from "../../components/offline-banner";
import { AskAiButton } from "../../components/ask-ai-button";
import { EmptyState, Button, askConfirm } from "../../components/ui";
import {
  canDeleteAuthoredRow,
  groupByCategory,
  inspectionProgress,
  weightStatus,
  type InspectionItem,
  type InspectionStatus,
  type InspectionView,
} from "../../lib/inspection";
import { FEATURE_API_TIMEOUT_MS, persistOrgIdInUrl } from "../../lib/nav/resolve-org";
import { getFeatureSnapshot, putFeatureSnapshot } from "../../lib/offline/feature-cache";
import { withOrgHref } from "../../lib/nav/product-nav";
import { classifyLoadFailure, loadFailureCopy } from "../../lib/ui/load-failure";
import { teamProseLabel } from "../../components/app-shell-model";
import { mentionsWaitlist, withWaitlistLink } from "../../components/waitlist-link";
import { LoadingLines } from "../../components/ui/skeleton";

type ActionBody = Record<string, unknown> & { action: string; orgId: string };

function isInspectionView(value: unknown): value is InspectionView {
  if (!value || typeof value !== "object") return false;
  const status = (value as { status?: unknown }).status;
  return status === "setup_required" || status === "ready";
}

async function persistInspectionSnapshot(orgHint: string, data: InspectionView): Promise<void> {
  const cacheOrg = data.context.orgId?.trim() || orgHint;
  if (!cacheOrg) return;
  try {
    await putFeatureSnapshot("inspection", cacheOrg, data);
    if (!orgHint) await putFeatureSnapshot("inspection", "_", data);
  } catch {
    // Live checklist already painted; IndexedDB is best-effort.
  }
}

const STATUS_LABEL: Record<InspectionStatus, string> = { pending: "—", pass: "Pass", fail: "Fail", na: "N/A" };

function fmtWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function ItemRow({
  item,
  busy,
  canDelete,
  onStatus,
  onDelete,
}: {
  item: InspectionItem;
  busy: boolean;
  canDelete: boolean;
  onStatus: (status: InspectionStatus, note?: string) => void;
  onDelete: () => void;
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(item.note);
  useEffect(() => setNote(item.note), [item.note]);

  return (
    <li className={`insp-item s-${item.status}`}>
      <div className="insp-item-main">
        <span className="insp-req">
          {item.requirement}
          {item.isCustom ? <em className="insp-custom">Custom</em> : null}
          {item.note ? <small className="app-muted"> · {item.note}</small> : null}
        </span>
        <span className="insp-buttons" role="group" aria-label="Set status">
          {(["pass", "fail", "na"] as const).map((status) => (
            <button
              key={status}
              type="button"
              className={item.status === status ? `insp-btn ${status} active` : `insp-btn ${status}`}
              disabled={busy}
              onClick={() => onStatus(item.status === status ? "pending" : status)}
            >
              {STATUS_LABEL[status]}
            </button>
          ))}
          <button type="button" className="insp-link" disabled={busy} onClick={() => setNoteOpen((value) => !value)}>
            Note
          </button>
          {item.isCustom && canDelete ? (
            <button type="button" className="insp-link danger" disabled={busy} onClick={onDelete} aria-label="Delete item">
              ✕
            </button>
          ) : null}
        </span>
      </div>
      {item.checkedByName && item.checkedAt && item.status !== "pending" ? (
        <small className="insp-meta">
          {STATUS_LABEL[item.status]} by {item.checkedByName} · {fmtWhen(item.checkedAt)}
        </small>
      ) : null}
      {noteOpen ? (
        <form
          className="insp-note-form"
          onSubmit={(event) => {
            event.preventDefault();
            onStatus(item.status, note.trim());
            setNoteOpen(false);
          }}
        >
          <input aria-label={`Note for ${item.requirement}`} value={note} disabled={busy} placeholder="e.g. Need to re-torque main breaker mount" onChange={(e) => setNote(e.target.value)} />
          <Button variant="secondary" size="sm" type="submit" disabled={busy}>
            Save note
          </Button>
        </form>
      ) : null}
    </li>
  );
}

export default function InspectionClient() {
  const [view, setView] = useState<InspectionView | null>(null);
  const [error, setError] = useState("");
  const [fetchFailed, setFetchFailed] = useState(false);
  // Kept so an expired session offers sign-in instead of a Retry that cannot work.
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [robotLabel, setRobotLabel] = useState("competition");
  const [customCategory, setCustomCategory] = useState("Game-specific");
  const [customReq, setCustomReq] = useState("");
  const [weightInput, setWeightInput] = useState("");
  const [weightConfig, setWeightConfig] = useState("with bumpers");
  const [limitInput, setLimitInput] = useState("");
  const [requestedOrg, setRequestedOrg] = useState("");
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const viewRef = useRef<InspectionView | null>(null);
  viewRef.current = view;

  const load = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const urlOrg = params.get("orgId")?.trim() ?? "";
    setRequestedOrg(urlOrg);
    let hadCache = Boolean(viewRef.current);
    try {
      const cached = await getFeatureSnapshot<InspectionView>("inspection", urlOrg || "_");
      if (!viewRef.current && cached?.data && isInspectionView(cached.data)) {
        setView(cached.data);
        setFromCache(true);
        setCachedAt(cached.cachedAt);
        hadCache = true;
      }
    } catch {
      // IndexedDB missing or blocked; live fetch still runs.
    }
    setFetchFailed(false);
    setErrorStatus(null);
    try {
      const response = await fetch(`/api/inspection${urlOrg ? `?orgId=${encodeURIComponent(urlOrg)}` : ""}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
      });
      const data = (await response.json()) as InspectionView | { error?: string };
      if (response.status === 401 || response.status === 403) {
        setView(null);
        setFromCache(false);
        setCachedAt(null);
        setError("error" in data && data.error ? data.error : "Could not load inspection.");
        setErrorStatus(response.status);
        setFetchFailed(true);
        return;
      }
      if (!response.ok || !isInspectionView(data)) {
        if (hadCache || viewRef.current) {
          setFromCache(true);
          setError(staleCopyNotice("Inspection"));
          setFetchFailed(false);
        } else {
          setError("error" in data && data.error ? data.error : "Could not load inspection.");
          setErrorStatus(response.status);
          setFetchFailed(true);
        }
        return;
      }
      setError("");
      if (data.status === "ready" && data.context.orgId) persistOrgIdInUrl(data.context.orgId);
      setView(data);
      setFromCache(false);
      setCachedAt(null);
      await persistInspectionSnapshot(urlOrg, data);
    } catch {
      if (hadCache || viewRef.current) {
        setFromCache(true);
        setError(staleCopyNotice("Inspection"));
        setFetchFailed(false);
      } else {
        setFetchFailed(true);
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async (body: ActionBody, key: string) => {
      setBusyKey(key);
      setError("");
      try {
        const response = await fetch("/api/inspection", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
        });
        const data = (await response.json()) as { error?: string };
        if (!response.ok) {
          setError(data.error ?? "Action failed.");
          return;
        }
        await load();
      } catch {
        setError("Network error — changes were not saved.");
      } finally {
        setBusyKey(null);
      }
    },
    [load],
  );

  const ready = view?.status === "ready" ? view : null;
  const robotItems = useMemo(
    () => (ready ? ready.items.filter((item) => item.robotLabel === robotLabel) : []),
    [ready, robotLabel],
  );
  const robotLabels = useMemo(() => {
    const labels = new Set<string>(["competition"]);
    for (const item of ready?.items ?? []) labels.add(item.robotLabel);
    for (const weight of ready?.weights ?? []) labels.add(weight.robotLabel);
    labels.add("practice");
    return [...labels];
  }, [ready]);

  if (!view) {
    return (
      <main className="module-page insp-page">
        <header className="app-page-header">
          <div>
            <span className="breadcrumbs">Competition / Inspection</span>
            <h1>Robot Inspection</h1>
          </div>
        </header>
        <OfflineBanner feature="Inspection" fromCache={fromCache} cachedAt={cachedAt} />
        <div className="app-card insp-empty">
          {fetchFailed ? (
            (() => {
              const kind = classifyLoadFailure({
                status: errorStatus,
                message: error,
                online: typeof navigator === "undefined" ? true : navigator.onLine,
              });
              const copy = loadFailureCopy(kind, {
                nextPath:
                  typeof window === "undefined"
                    ? null
                    : `${window.location.pathname}${window.location.search}`,
                message: error || "Check your connection and try again.",
              });
              return (
                <>
                  <strong>{copy.title}</strong>
                  <p className="app-muted">{copy.description}</p>
                  {copy.primary ? (
                    <Button as="a" variant="primary" href={copy.primary.href}>
                      {copy.primary.label}
                    </Button>
                  ) : null}
                  {copy.showRetry ? (
                    <Button variant="secondary" type="button" onClick={() => void load()}>
                      Retry
                    </Button>
                  ) : null}
                </>
              );
            })()
          ) : (
            <LoadingLines label="Loading inspection…" />
          )}
        </div>
      </main>
    );
  }

  if (view.status === "setup_required") {
    const offerWaitlist = !requestedOrg && mentionsWaitlist(view.message);
    return (
      <main className="module-page insp-page">
        <header className="app-page-header">
          <div>
            <span className="breadcrumbs">Competition / Inspection</span>
            <h1>Robot Inspection</h1>
            <p>
              {offerWaitlist
                ? withWaitlistLink(view.message)
                : "Self-inspect against the standard checklist before the real inspector arrives."}
            </p>
          </div>
        </header>
        <OfflineBanner feature="Inspection" fromCache={fromCache} cachedAt={cachedAt} />
        <EmptyState
          className={offerWaitlist ? "insp-empty insp-setup" : "insp-empty"}
          badge="Needs setup"
          badgeTone="setup"
          title="Choose your team"
          description={offerWaitlist ? withWaitlistLink(view.message) : view.message}
        >
          {offerWaitlist ? (
            <div className="insp-setup-actions">
              <Button as="a" variant="primary" href="/workspace">
                Choose your team
              </Button>
              <a className="insp-setup-waitlist" href="/#waitlist">
                Join the waitlist
              </a>
            </div>
          ) : (
            <Button as="a" variant="primary" href="/workspace">
              Choose your team
            </Button>
          )}
        </EmptyState>
      </main>
    );
  }

  const orgId = view.context.orgId ?? "";
  const canAdmin = view.context.role === "owner" || view.context.role === "admin";
  const progress = inspectionProgress(robotItems);
  const groups = groupByCategory(robotItems);
  const robotWeights = view.weights.filter((weight) => weight.robotLabel === robotLabel);
  const scale = weightStatus(robotWeights, view.weightLimitLbs);
  const busy = busyKey != null;

  return (
    <main className="module-page insp-page">
      <header className="app-page-header">
        <div>
          <span className="breadcrumbs">Competition / Inspection</span>
          <h1>Robot Inspection</h1>
          <p>
            Pre-inspection checklist and weigh-ins for {teamProseLabel(view.context.teamNumber, view.context.orgName) ?? "your team"}. Not an official inspection — pass the
            real one at the event.
          </p>
        </div>
        <div className="insp-header-actions">
          <select value={robotLabel} aria-label="Robot" onChange={(event) => setRobotLabel(event.target.value)}>
            {robotLabels.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
          {progress.ready ? <span className="app-badge good">Ready for inspection</span> : null}
          {/* This checklist is one step of a three-step job: check the robot,
              weigh it, then work the copilot's flags. It used to end here with
              no way forward. */}
          <nav className="product-hub-related" aria-label="Related inspection tools">
            <a href={withOrgHref("/robot-weigh-in", orgId || null)}>Weigh-in</a>
            <a href={withOrgHref("/inspection-copilot", orgId || null)}>Inspection</a>
          </nav>
        </div>
      </header>

      <OfflineBanner feature="Inspection" fromCache={fromCache} cachedAt={cachedAt} />

      {error ? (
        <p {...staleCopyProps(error)}>
          {error}
        </p>
      ) : null}

      <div className="insp-summary">
        <div className="insp-summary-tile">
          <strong>{progress.percent}%</strong>
          <span>
            resolved · {progress.pass} pass / {progress.fail} fail / {progress.pending} open
          </span>
          <span className="insp-track">
            <i style={{ width: `${progress.percent}%` }} className={progress.fail > 0 ? "warn" : undefined} />
          </span>
        </div>
        <div className={scale.over ? "insp-summary-tile warn" : "insp-summary-tile"}>
          <strong>{scale.latest ? `${scale.latest.totalLbs} lb` : "—"}</strong>
          <span>
            latest weight vs {view.weightLimitLbs} lb limit
            {scale.marginLbs != null ? ` · ${scale.over ? `${Math.abs(scale.marginLbs)} lb OVER` : `${scale.marginLbs} lb margin`}` : ""}
          </span>
        </div>
      </div>

      <div className="insp-layout">
        <section className="insp-panel">
          {robotItems.length === 0 ? (
            <EmptyState
              className="insp-empty"
              title={`No checklist yet for “${robotLabel}”`}
              description="Load the standard FRC self-inspection checklist, then add game-specific items."
            >
              <Button variant="primary" type="button" disabled={busy} onClick={() => void run({ action: "seed_checklist", orgId, robotLabel }, "seed")}>
                Load standard checklist
              </Button>
            </EmptyState>
          ) : (
            <>
              {groups.map((group) => (
                <article key={group.category} className="app-card insp-group">
                  <h2>{group.category}</h2>
                  <ul>
                    {group.items.map((item) => (
                      <ItemRow
                        key={item.id}
                        item={item}
                        busy={busyKey === `item:${item.id}`}
                        canDelete={canDeleteAuthoredRow({
                          role: view.context.role,
                          userId: view.context.userId,
                          authorId: item.createdBy,
                        })}
                        onStatus={(status, note) =>
                          void run(
                            { action: "set_status", orgId, id: item.id, status, ...(note !== undefined ? { note } : {}) },
                            `item:${item.id}`,
                          )
                        }
                        onDelete={() => void run({ action: "delete_item", orgId, id: item.id }, `item:${item.id}`)}
                      />
                    ))}
                  </ul>
                </article>
              ))}
              <form
                className="insp-add app-card"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!customReq.trim()) return;
                  void run(
                    { action: "add_item", orgId, robotLabel, category: customCategory.trim() || "Game-specific", requirement: customReq.trim() },
                    "add-item",
                  ).then(() => setCustomReq(""));
                }}
              >
                <h2>Add game-specific item</h2>
                <div className="insp-add-row">
                  <input aria-label="Inspection category" value={customCategory} disabled={busy} placeholder="Category" onChange={(e) => setCustomCategory(e.target.value)} />
                  <input
                    aria-label="Inspection requirement"
                    value={customReq}
                    disabled={busy}
                    placeholder="Requirement (e.g. Extension within this year's limit)"
                    onChange={(e) => setCustomReq(e.target.value)}
                  />
                  <Button variant="secondary" type="submit" disabled={busy || !customReq.trim()}>
                    Add
                  </Button>
                </div>
                <div className="insp-tools">
                  <button type="button" className="insp-link" disabled={busy} onClick={() => void run({ action: "seed_checklist", orgId, robotLabel }, "seed")}>
                    Re-sync standard items
                  </button>
                  <button
                    type="button"
                    className="insp-link danger"
                    disabled={busy}
                    onClick={async () => {
                      if (await askConfirm({ title: "Reset every item on this robot to pending?", body: "(Keeps custom items.)", confirmLabel: "Reset items", tone: "destructive" })) {
                        void run({ action: "reset_checklist", orgId, robotLabel }, "reset");
                      }
                    }}
                  >
                    Reset for next event
                  </button>
                </div>
              </form>
            </>
          )}
        </section>

        <section className="insp-panel">
          <article className="app-card insp-weigh">
            <h2>Weigh-in</h2>
            <form
              className="insp-weigh-form"
              onSubmit={(event) => {
                event.preventDefault();
                const lbs = Number(weightInput);
                if (!Number.isFinite(lbs) || lbs <= 0) return;
                void run(
                  { action: "log_weight", orgId, robotLabel, totalLbs: lbs, config: weightConfig.trim() },
                  "weigh",
                ).then(() => setWeightInput(""));
              }}
            >
              <input
                type="number"
                step="any"
                min={0}
                placeholder="lbs"
                aria-label="Robot weight in pounds"
                value={weightInput}
                disabled={busy}
                onChange={(e) => setWeightInput(e.target.value)}
              />
              <input aria-label="Weigh-in configuration" value={weightConfig} disabled={busy} placeholder="Configuration" onChange={(e) => setWeightConfig(e.target.value)} />
              <Button variant="primary" type="submit" disabled={busy || !weightInput}>
                Log weight
              </Button>
            </form>
            {canAdmin ? (
              <form
                className="insp-limit-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const limit = Number(limitInput);
                  if (!Number.isFinite(limit) || limit <= 0) return;
                  void run({ action: "set_weight_limit", orgId, weightLimitLbs: limit }, "limit").then(() => setLimitInput(""));
                }}
              >
                <input
                  type="number"
                  step="any"
                  min={0}
                  placeholder={`Limit (${view.weightLimitLbs} lb)`}
                  aria-label="Season weight limit in pounds"
                  value={limitInput}
                  disabled={busy}
                  onChange={(e) => setLimitInput(e.target.value)}
                />
                <Button variant="secondary" size="sm" type="submit" disabled={busy || !limitInput}>
                  Set season limit
                </Button>
              </form>
            ) : null}
            <ul className="insp-weights">
              {robotWeights.map((weight) => (
                <li key={weight.id} className={weight.totalLbs > view.weightLimitLbs ? "over" : undefined}>
                  <span>
                    <b>{weight.totalLbs} lb</b>
                    {weight.config ? ` · ${weight.config}` : ""}
                    <small className="app-muted">
                      {" "}
                      {fmtWhen(weight.weighedAt)}
                      {weight.recordedByName ? ` · ${weight.recordedByName}` : ""}
                    </small>
                  </span>
                  {canDeleteAuthoredRow({
                    role: view.context.role,
                    userId: view.context.userId,
                    authorId: weight.recordedBy,
                  }) ? (
                    <button
                      type="button"
                      className="insp-link danger"
                      aria-label="Delete weigh-in"
                      disabled={busy}
                      onClick={() => void run({ action: "delete_weight", orgId, id: weight.id }, `w:${weight.id}`)}
                    >
                      ✕
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
            {robotWeights.length === 0 ? <p className="app-muted">No weigh-ins yet for this robot.</p> : null}
          </article>
          {/* One way into AI from every page: Ask AI on this page's skill (was an "Analyze" panel). */}
          <div className="ask-ai-row">
            <AskAiButton orgId={orgId} skill="inspection" prompt="What could fail us at inspection?" />
            <p>Inspection plan from your checklist, failures and weigh-ins.</p>
          </div>
        </section>
      </div>
    </main>
  );
}

"use client";

import { staleCopyNotice, staleCopyProps } from "../../lib/ui/stale-copy";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { OfflineBanner } from "../../components/offline-banner";
import {
  Badge,
  type BadgeTone,
  EmptyState,
  ErrorState,
  PageHeader,
  Panel,
  SoftBlockSkeleton,
  StatTile, Button } from "../../components/ui";
import { matchDeltaAlertTypeLabel, matchDeltaSeverityLabel } from "../../lib/match-delta-watcher";
import type { MatchDeltaWatcherView } from "../../lib/match-delta-watcher/compute-match-delta-watcher";
import {
  MATCH_DELTA_WATCHER_RELATED_INCLUDE,
  classifyMatchDeltaWatcherShell,
  formatMatchDeltaWatcherMetric,
  formatMatchDeltaWatcherRate,
  matchDeltaWatcherNextActions,
  matchDeltaWatcherRelatedLinks,
  matchDeltaWatcherSetupSteps,
  matchDeltaWatcherShellCopy,
  shouldShowMatchDeltaWatcherSummaryTiles,
  type MatchDeltaWatcherNextAction,
  type MatchDeltaWatcherShellKind,
} from "../../lib/match-delta-watcher/match-delta-watcher-related";
import { hubHref, hubWorkbenchHref } from "../../lib/nav/hubs";
import { namedEventOption, scoutEventLabel } from "../../lib/scouting/scouting-related";
import { FEATURE_API_TIMEOUT_MS } from "../../lib/nav/resolve-org";
import { getFeatureSnapshot, putFeatureSnapshot } from "../../lib/offline/feature-cache";
import "./match-delta-watcher.css";

function isMatchDeltaWatcherView(value: unknown): value is MatchDeltaWatcherView {
  if (!value || typeof value !== "object") return false;
  const status = (value as { status?: unknown }).status;
  return status === "setup_required" || status === "live";
}

async function persistMatchDeltaSnapshot(
  orgHint: string,
  eventHint: string,
  data: MatchDeltaWatcherView,
): Promise<void> {
  const cacheOrg =
    "orgId" in data && typeof data.orgId === "string" && data.orgId.trim() ? data.orgId : orgHint;
  if (!cacheOrg) return;
  const key = eventHint || (data.status === "live" ? data.eventKey : "");
  try {
    await putFeatureSnapshot("match-delta", cacheOrg, data, key);
    if (!orgHint) await putFeatureSnapshot("match-delta", "_", data, key);
  } catch {
    // Live watcher already painted; IndexedDB is best-effort.
  }
}

const severityTone: Record<string, BadgeTone | undefined> = {
  critical: "danger",
  watch: "setup",
  info: "good",
};

type LiveView = Extract<MatchDeltaWatcherView, { status: "live" }>;

function RelatedStrip({ orgId }: { orgId?: string | null }) {
  const links = matchDeltaWatcherRelatedLinks(orgId, {
    include: [...MATCH_DELTA_WATCHER_RELATED_INCLUDE],
  });
  if (!links.length) return null;
  return (
    <nav className="product-hub-related mdw-related" aria-label="Related competition tools">
      {links.map((link) => (
        <a key={link.id} href={link.href}>{link.label}</a>
      ))}
    </nav>
  );
}

function NextActionsPanel({ actions }: { actions: MatchDeltaWatcherNextAction[] }) {
  if (!actions.length) return null;
  return (
    <section className="app-card soft-panel edc-next-actions mdw-next-actions" aria-label="Next actions">
      <header>
        <h2>Next actions</h2>
      </header>
      <ol>
        {actions.map((action) => (
          <li key={action.id} className={action.primary ? "primary" : undefined}>
            <a className="edc-next-action" href={action.href}>
              <strong>{action.label}</strong>
              <span>{action.detail}</span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

function WatcherShell({
  description,
  orgId,
  shell,
  error,
  onRetry,
  action,
  emptyTitle,
  children,
}: {
  description: string;
  orgId?: string | null;
  shell: MatchDeltaWatcherShellKind;
  error?: string;
  onRetry?: () => void;
  action?: { href: string; label: string } | null;
  emptyTitle?: string;
  children?: ReactNode;
}) {
  const actions = matchDeltaWatcherNextActions({ orgId, shell });
  const copy = matchDeltaWatcherShellCopy(shell);
  const competitionHref = hubWorkbenchHref("competition", "match-delta-watcher", orgId);
  const setup = shell === "setup" ? matchDeltaWatcherSetupSteps(orgId)[0] : null;

  return (
    <main className="module-page mdw-page soft-gate">
      <PageHeader
        breadcrumbs={
          <>
            <a href={competitionHref}>Competition</a>
            {" / Match-Delta Watcher"}
          </>
        }
        title="Match-Delta Watcher"
        description={description}
      >
        <RelatedStrip orgId={orgId} />
      </PageHeader>
      {children}
      {shell === "loading" ? (
        <div role="status" aria-busy="true" aria-label="Loading match-delta watcher">
          <SoftBlockSkeleton lines={4} />
        </div>
      ) : shell === "error" ? (
        <ErrorState message={error ?? copy.description} onRetry={onRetry} />
      ) : (
        <EmptyState
          soft
          badge={copy.badge}
          badgeTone="setup"
          title={emptyTitle ?? copy.title}
          description={action && orgId ? description : (error ?? copy.description)}
        >
          {action ? (
            <Button as="a" variant="primary" href={action.href}>
              {action.label}
            </Button>
          ) : setup ? (
            <Button as="a" variant="primary" href={setup.href}>
              {setup.label}
            </Button>
          ) : null}
          {shell === "empty" ? (
            <Button as="a" variant="primary" href={hubHref("/competition", "strategy", orgId)}>
              Score predictions
            </Button>
          ) : null}
        </EmptyState>
      )}
      {shell === "ready" ? <NextActionsPanel actions={actions} /> : null}
    </main>
  );
}

export default function MatchDeltaWatcherClient() {
  const [view, setView] = useState<MatchDeltaWatcherView | null>(null);
  const [error, setError] = useState("");
  const [fetchFailed, setFetchFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [eventKey, setEventKey] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const viewRef = useRef<MatchDeltaWatcherView | null>(null);
  viewRef.current = view;

  const load = useCallback((eventOverride?: string) => {
    void (async () => {
      const params = new URLSearchParams(window.location.search);
      const urlOrg = params.get("orgId")?.trim() ?? "";
      const eventQuery = eventOverride ?? params.get("eventKey") ?? "";
      let hadCache = Boolean(viewRef.current);
      try {
        const cached = await getFeatureSnapshot<MatchDeltaWatcherView>(
          "match-delta",
          urlOrg || "_",
          eventQuery,
        );
        if (!viewRef.current && cached?.data && isMatchDeltaWatcherView(cached.data)) {
          setView(cached.data);
          if (cached.data.status === "live") setEventKey(cached.data.eventKey);
          setFromCache(true);
          setCachedAt(cached.cachedAt);
          hadCache = true;
        }
      } catch {
        // IndexedDB missing or blocked; live fetch still runs.
      }
      setFetchFailed(false);
      setError("");
      const query = new URLSearchParams();
      if (urlOrg) query.set("orgId", urlOrg);
      if (eventQuery) query.set("eventKey", eventQuery);
      try {
        const response = await fetch(
          `/api/match-delta-watcher${query.toString() ? `?${query.toString()}` : ""}`,
          {
            cache: "no-store",
            signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
          },
        );
        const data = (await response.json()) as MatchDeltaWatcherView | { error?: string };
        if (!response.ok || !isMatchDeltaWatcherView(data)) {
          if (hadCache || viewRef.current) {
            setFromCache(true);
            setError(staleCopyNotice("Match-delta watcher"));
            setFetchFailed(false);
          } else {
            setFetchFailed(true);
          }
          return;
        }
        setView(data);
        if (data.status === "live") setEventKey(data.eventKey);
        setFromCache(false);
        setCachedAt(null);
        await persistMatchDeltaSnapshot(urlOrg, eventQuery || (data.status === "live" ? data.eventKey : ""), data);
      } catch {
        if (hadCache || viewRef.current) {
          setFromCache(true);
          setError(staleCopyNotice("Match-delta watcher"));
          setFetchFailed(false);
        } else {
          setFetchFailed(true);
        }
      }
    })();
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const orgId = view && "orgId" in view ? view.orgId : null;
  const watchedCount = view?.status === "live" ? view.summary.totalWatchedMatches : 0;
  const unacknowledgedCount = view?.status === "live" ? view.summary.unacknowledgedAlerts : 0;

  const shell = classifyMatchDeltaWatcherShell({
    loading: view == null && !fetchFailed,
    fetchFailed,
    status: view?.status ?? null,
    orgId,
    watchedCount,
  });
  const shellCopy = matchDeltaWatcherShellCopy(shell);
  const nextActions = matchDeltaWatcherNextActions({
    orgId,
    shell: shell === "empty" ? "ready" : shell,
    watchedCount,
    unacknowledgedCount,
  });
  const competitionHref = hubWorkbenchHref("competition", "match-delta-watcher", orgId);
  const showTiles = shouldShowMatchDeltaWatcherSummaryTiles(watchedCount);
  const loaded = view?.status === "live";

  const mutate = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!orgId || busy) return;
      setBusy(true);
      setError("");
      try {
        const response = await fetch("/api/match-delta-watcher", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orgId, eventKey: eventKey ?? undefined, ...payload }),
          signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
        });
        const data = (await response.json()) as MatchDeltaWatcherView | { error?: string };
        if (!response.ok || !("status" in data)) {
          setError("error" in data && data.error ? data.error : "That didn't go through. Check your connection and try again.");
          return;
        }
        setView(data);
        if (data.status === "live") setEventKey(data.eventKey);
        void persistMatchDeltaSnapshot(orgId, eventKey ?? (data.status === "live" ? data.eventKey : ""), data);
      } catch {
        setError("Network error — please try again.");
      } finally {
        setBusy(false);
      }
    },
    [orgId, eventKey, busy],
  );

  if (shell === "loading") {
    return (
      <WatcherShell description={shellCopy.description} orgId={null} shell="loading">
        <OfflineBanner feature="Match-delta watcher" fromCache={fromCache} cachedAt={cachedAt} />
      </WatcherShell>
    );
  }

  if (shell === "error") {
    return (
      <WatcherShell
        description={shellCopy.description}
        orgId={orgId}
        shell="error"
        error={error || shellCopy.description}
        onRetry={() => load()}
      >
        <OfflineBanner feature="Match-delta watcher" fromCache={fromCache} cachedAt={cachedAt} />
      </WatcherShell>
    );
  }

  if (shell === "setup") {
    const setupView = view?.status === "setup_required" ? view : null;
    const step = setupView?.orgId ? setupView.steps[0] : null;
    return (
      <WatcherShell
        description={setupView ? setupView.message : shellCopy.description}
        orgId={orgId}
        shell="setup"
        emptyTitle={setupView?.orgId ? setupView.message : undefined}
        action={step ? { href: step.href, label: step.label } : undefined}
      >
        <OfflineBanner feature="Match-delta watcher" fromCache={fromCache} cachedAt={cachedAt} />
      </WatcherShell>
    );
  }

  if (view?.status !== "live") {
    return (
      <WatcherShell description={shellCopy.description} orgId={orgId} shell="setup">
        <OfflineBanner feature="Match-delta watcher" fromCache={fromCache} cachedAt={cachedAt} />
      </WatcherShell>
    );
  }

  return (
    <main className="module-page mdw-page">
      <PageHeader
        breadcrumbs={
          <>
            <a href={competitionHref}>Competition</a>
            {" / Match-Delta Watcher"}
          </>
        }
        title="Match-Delta Watcher"
        description="Watches official match results as they land and flags when reality diverges from your prediction model or pick-list priorities."
      >
        <div className="mdw-header-actions">
          <RelatedStrip orgId={orgId} />
          {view.events.length > 0 ? (
            <label className="app-muted mdw-filter">
              Event
              <select
                value={eventKey ?? view.eventKey}
                onChange={(event) => {
                  const next = event.target.value;
                  setEventKey(next);
                  load(next);
                }}
              >
                {view.events.map((value) => {
                  const event = namedEventOption(value);
                  if (!event) return null;
                  return (
                    <option key={event.eventKey} value={event.eventKey}>
                      {scoutEventLabel(event) ?? event.eventKey}
                    </option>
                  );
                })}
              </select>
            </label>
          ) : null}
          <Button variant="secondary" id="match-delta-scan" type="button" disabled={busy} onClick={() => mutate({ action: "scan-event" })}>
            Scan for deltas
          </Button>
        </div>
      </PageHeader>

      <OfflineBanner feature="Match-delta watcher" fromCache={fromCache} cachedAt={cachedAt} />

      {error ? (
        <p {...staleCopyProps(error)}>
          {error}
        </p>
      ) : null}

      {showTiles ? (
        <Panel className="mdw-panel">
          <div className="mdw-stats">
            <StatTile label="Watched matches" value={formatMatchDeltaWatcherMetric(view.summary.totalWatchedMatches, loaded)} />
            <StatTile
              label="Prediction accuracy"
              value={formatMatchDeltaWatcherRate(view.summary.accuracyRate, loaded, {
                hasWatched: (view.summary.winnerPicks ?? watchedCount) > 0,
              })}
            />
            <StatTile label="Total alerts" value={formatMatchDeltaWatcherMetric(view.summary.totalAlerts, loaded)} />
            <StatTile label="Critical alerts" value={formatMatchDeltaWatcherMetric(view.summary.criticalAlerts, loaded)} />
            <StatTile
              label="Unacknowledged"
              value={formatMatchDeltaWatcherMetric(view.summary.unacknowledgedAlerts, loaded)}
            />
          </div>
        </Panel>
      ) : null}

      <ConfigPanel view={view} busy={busy} mutate={mutate} />
      <AlertsPanel view={view} busy={busy} mutate={mutate} />
      <NextActionsPanel actions={nextActions} />
    </main>
  );
}

function ConfigPanel({
  view,
  busy,
  mutate,
}: {
  view: LiveView;
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  const enabled = view.config?.enabled ?? true;
  const threshold = view.config?.upsetThreshold ?? 0.65;
  return (
    <Panel className="mdw-panel">
      <header className="mdw-config-header">
        <div>
          <h2>
            Watch settings — {scoutEventLabel({ eventName: view.eventName, eventKey: view.eventKey }) ?? "Your event"}
          </h2>
          <small className="app-muted">
            {view.config ? "Configured from real scans" : "Not yet configured — using defaults until saved."}
          </small>
        </div>
        <Badge tone={enabled ? "good" : "setup"}>{enabled ? "Enabled" : "Disabled"}</Badge>
      </header>
      <div className="mdw-config-controls">
        <label className="mdw-check">
          <input
            type="checkbox"
            checked={enabled}
            disabled={busy}
            onChange={(event) =>
              mutate({ action: "set-config", enabled: event.target.checked, upsetThreshold: threshold })
            }
          />
          Watch this event
        </label>
        <label className="app-muted mdw-filter">
          Critical confidence threshold
          <input
            type="number"
            min={0.51}
            max={1}
            step={0.01}
            value={threshold}
            disabled={busy}
            onChange={(event) =>
              mutate({ action: "set-config", enabled, upsetThreshold: Number(event.target.value) || 0.65 })
            }
          />
        </label>
      </div>
    </Panel>
  );
}

function AlertsPanel({
  view,
  busy,
  mutate,
}: {
  view: LiveView;
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  if (view.alerts.length === 0) {
    return (
      <EmptyState
        soft
        badge="No deltas yet"
        badgeTone="setup"
        title="No divergence detected"
        description="Run a scan once official results are posted for this event."
      />
    );
  }
  return (
    <Panel id="match-delta-alerts" className="mdw-panel">
      <h2>Alerts</h2>
      <ul className="mdw-alert-list">
        {view.alerts.map((alert) => (
          <li key={alert.id} className="mdw-alert-row">
            <div>
              <Badge tone={severityTone[alert.severity] ?? "neutral"}>
                {matchDeltaSeverityLabel(alert.severity)}
              </Badge>{" "}
              <strong>
                {alert.compLevel.toUpperCase()} {alert.matchNumber} · {matchDeltaAlertTypeLabel(alert.alertType)}
              </strong>
              <small className="app-muted mdw-block">{alert.summary}</small>
              {alert.teamsInvolved.length > 0 ? (
                <small className="app-muted">{alert.teamsInvolved.join(", ")}</small>
              ) : null}
            </div>
            {alert.acknowledged ? (
              <span className="app-muted">Acknowledged</span>
            ) : (
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => mutate({ action: "acknowledge-alert", alertId: alert.id })}
              >
                Acknowledge
              </button>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

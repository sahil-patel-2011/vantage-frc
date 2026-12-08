"use client";

import { staleCopyNotice, staleCopyProps } from "../../lib/ui/stale-copy";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { OfflineBanner } from "../../components/offline-banner";
import { EmptyState, PageHeader, Panel, Button, useConfirm } from "../../components/ui";
import { scoutEventLabel } from "../../lib/scouting/scouting-related";
import type { TeamTagsView } from "../../lib/team-tags/compute-team-tags";
import { hubHref } from "../../lib/nav/hubs";
import { FEATURE_API_TIMEOUT_MS } from "../../lib/nav/resolve-org";
import { getFeatureSnapshot, putFeatureSnapshot } from "../../lib/offline/feature-cache";
import { withOrgHref } from "../../lib/nav/product-nav";
import { classifyLoadFailure, loadFailureCopy } from "../../lib/ui/load-failure";
import "./team-tags.css";
import { LoadingLines } from "../../components/ui/skeleton";

type LiveView = Extract<TeamTagsView, { status: "live" }>;

function isTeamTagsView(value: unknown): value is TeamTagsView {
  if (!value || typeof value !== "object") return false;
  const status = (value as { status?: unknown }).status;
  return status === "setup_required" || status === "live";
}

async function persistTeamTagsSnapshot(orgHint: string, data: TeamTagsView): Promise<void> {
  const cacheOrg =
    "orgId" in data && typeof data.orgId === "string" && data.orgId.trim() ? data.orgId : orgHint;
  if (!cacheOrg) return;
  try {
    await putFeatureSnapshot("team-tags", cacheOrg, data);
    if (!orgHint) await putFeatureSnapshot("team-tags", "_", data);
  } catch {
    // Live tags already painted; IndexedDB is best-effort.
  }
}

export default function TeamTagsClient() {
  const confirm = useConfirm();
  const [view, setView] = useState<TeamTagsView | null>(null);
  const [error, setError] = useState("");
  // Kept so an expired session offers sign-in instead of a dead end.
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const viewRef = useRef<TeamTagsView | null>(null);
  viewRef.current = view;

  const load = useCallback(async () => {
    const orgId = new URLSearchParams(window.location.search).get("orgId")?.trim() ?? "";
    const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : "";
    setErrorStatus(null);
    let hadCache = Boolean(viewRef.current);
    try {
      const cached = await getFeatureSnapshot<TeamTagsView>("team-tags", orgId || "_");
      if (!viewRef.current && cached?.data && isTeamTagsView(cached.data)) {
        setView(cached.data);
        setFromCache(true);
        setCachedAt(cached.cachedAt);
        hadCache = true;
      }
    } catch {
      // IndexedDB missing or blocked; live fetch still runs.
    }
    try {
      const response = await fetch(`/api/team-tags${query}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
      });
      const data = (await response.json()) as TeamTagsView | { error?: string };
      if (!response.ok || !isTeamTagsView(data)) {
        if (hadCache || viewRef.current) {
          setFromCache(true);
          setError(staleCopyNotice("Drive-team tags"));
        } else {
          setErrorStatus(response.status);
          setError("error" in data && data.error ? data.error : "Could not load drive-team tags.");
        }
        return;
      }
      setView(data);
      setFromCache(false);
      setCachedAt(null);
      setError("");
      await persistTeamTagsSnapshot(orgId, data);
    } catch {
      if (hadCache || viewRef.current) {
        setFromCache(true);
        setError(staleCopyNotice("Drive-team tags"));
      } else {
        setError("Network error — please try again.");
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const live = view?.status === "live" ? view : null;
  const orgId = live?.orgId ?? (view && "orgId" in view ? view.orgId : null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!live || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/team-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "tag",
          orgId: live.orgId,
          tagId: data.get("tagId"),
          teamNumber: data.get("teamNumber"),
          notes: data.get("notes"),
        }),
        signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
      });
      const payload = (await response.json()) as TeamTagsView | { error?: string };
      if (!response.ok || !isTeamTagsView(payload)) {
        throw new Error("error" in payload && payload.error ? payload.error : "Could not save tag");
      }
      setView(payload);
      void persistTeamTagsSnapshot(live.orgId, payload);
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save tag");
    } finally {
      setBusy(false);
    }
  }

  async function remove(assignmentId: string) {
    if (!live || busy) return;
    const column = live.board.find((candidate) => candidate.teams.some((team) => team.assignmentId === assignmentId));
    const team = column?.teams.find((candidate) => candidate.assignmentId === assignmentId);
    const ok = await confirm({
      title: team ? `Remove ${team.teamNumber} from ${column?.name}?` : "Remove this tag?",
      body: "The tag comes off for everyone on your team. You can tag the team again any time.",
      confirmLabel: "Remove tag",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const response = await fetch("/api/team-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", orgId: live.orgId, assignmentId }),
        signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
      });
      const payload = (await response.json()) as TeamTagsView;
      if (payload && isTeamTagsView(payload)) {
        setView(payload);
        void persistTeamTagsSnapshot(live.orgId, payload);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="module-page team-tags-page">
      <PageHeader
        breadcrumbs={
          <>
            <a href={orgId ? hubHref("/competition", "scouting", orgId) : "/competition"}>Competition</a>
            {" / Drive-team tags"}
          </>
        }
        title="Drive-team tags"
        description="Label robots as you watch them. The board stays empty until someone applies a real tag — not a 1–10 scale, not TBA."
      />
      <OfflineBanner feature="Drive-team tags" fromCache={fromCache} cachedAt={cachedAt} />

      <nav className="product-hub-related" aria-label="Related qualitative tools">
        <a href={orgId ? withOrgHref("/pairwise", orgId) : "/pairwise"}>Pairwise ranking</a>
        <a href={orgId ? hubHref("/competition", "scouting", orgId) : "/scouting"}>Scouting</a>
        <a href={orgId ? hubHref("/competition", "pick-clock", orgId) : "/pick-clock"}>Pick clock</a>
      </nav>

      {error && view ? <p {...staleCopyProps(error, "app-muted")}>{error}</p> : null}
      {error && !view
        ? (() => {
            const copy = loadFailureCopy(
              classifyLoadFailure({
                status: errorStatus,
                message: error,
                online: typeof navigator === "undefined" ? true : navigator.onLine,
              }),
              {
                nextPath:
                  typeof window === "undefined"
                    ? null
                    : `${window.location.pathname}${window.location.search}`,
                message: error,
              },
            );
            return (
              <>
                <p className="app-muted" role="alert">
                  <strong>{copy.title}</strong> — {copy.description}
                </p>
                {copy.primary ? (
                  <Button as="a" variant="primary" href={copy.primary.href}>
                    {copy.primary.label}
                  </Button>
                ) : null}
              </>
            );
          })()
        : null}
      {!view && !error ? <LoadingLines label="Loading tags…" /> : null}

      {view?.status === "setup_required" ? (
        <EmptyState badge="Needs setup" badgeTone="setup" title={view.message}>
          {view.steps[0] ? (
            <Button as="a" variant="primary" href={view.steps[0].href}>
              {view.steps[0].label}
            </Button>
          ) : null}
        </EmptyState>
      ) : null}

      {live ? <LiveTags view={live} busy={busy} onSubmit={submit} onRemove={remove} /> : null}
    </main>
  );
}

function LiveTags({
  view,
  busy,
  onSubmit,
  onRemove,
}: {
  view: LiveView;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="team-tags-stack">
      <section className="app-card soft-panel" aria-label="Next actions">
        <h2>What to do next</h2>
        <ul className="team-tags-actions">
          {view.nextActions.map((action) => (
            <li key={action.id}>
              <Button as="a" variant="secondary" href={action.href}>
                {action.label}
              </Button>
              <span>{action.detail}</span>
            </li>
          ))}
        </ul>
      </section>

      <Panel>
        <p className="app-muted">
          Tag robots as you watch. Event {scoutEventLabel({ eventName: view.eventName, eventKey: view.eventKey }) ?? "not set"} — teams in the picker come from the synced event
          schedule.
        </p>
        <form className="team-tags-form" onSubmit={onSubmit}>
          <label>
            Team
            <input
              name="teamNumber"
              list="team-tags-teams"
              inputMode="numeric"
              required
              placeholder="1678"
            />
          </label>
          <label>
            Tag
            <select name="tagId" required defaultValue={view.defs[0]?.id ?? ""}>
              {view.defs.map((def) => (
                <option key={def.id} value={def.id}>
                  {def.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Note
            <input name="notes" placeholder="Optional — bumper lock, late auto…" />
          </label>
          <Button type="submit" variant="primary" disabled={busy || !view.defs.length}>
            Tag robot
          </Button>
        </form>
        <datalist id="team-tags-teams">
          {view.eventTeams.map((team) => (
            <option key={team} value={team} />
          ))}
        </datalist>
      </Panel>

      {view.pickReasons?.length ? (
        <section className="app-card soft-panel" aria-label="Pick reasons">
          <h2>Pick reasons</h2>
          <p className="app-muted">
            What pick clock can read from tags on this event&apos;s robots. Empty until a tag is applied.
          </p>
          <ul className="team-tags-actions">
            {view.pickReasons.map((reason) => (
              <li key={`${reason.teamNumber}-${reason.tagSlug}`}>
                <strong>{reason.teamNumber}</strong>
                <span>
                  {reason.label}
                  {reason.tone === "caution" ? " · caution" : reason.tone === "strong" ? " · strong" : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="team-tags-board" aria-label="Tag board">
        {view.board.map((column) => (
          <article key={column.tagId} className="app-card">
            <header>
              <h2>{column.name}</h2>
              <span className="app-muted">{column.teams.length}</span>
            </header>
            <ul>
              {column.teams.map((team) => (
                <li key={team.assignmentId}>
                  <strong>{team.teamNumber}</strong>
                  <span>{team.notes ?? (team.matchKey ? team.matchKey : "")}</span>
                  <Button type="button" variant="danger" disabled={busy} onClick={() => onRemove(team.assignmentId)}>
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          </article>
        ))}
        {!view.board.length ? (
          <EmptyState
            title="No robots tagged yet"
            description="Watch a match, then tag defense, climb, or partner fit. Counts stay at zero until you do."
          />
        ) : null}
      </section>
    </div>
  );
}

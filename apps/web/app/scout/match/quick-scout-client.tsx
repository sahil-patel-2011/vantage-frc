"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { Button, EmptyState, Skeleton } from "../../../components/ui";
import { readActiveScoutDraft, scoutDraftStorageKey } from "../../../lib/scouting/draft-autosave";
import { nextScoutTarget, scoutContext, describeScoutContext } from "../../../lib/scouting/scout-context";
import { excludedByLineup } from "../../../lib/scouting/scheduled-stations";
import { loadFailedCopy } from "../../../lib/scouting/load-state";
import { useOnline } from "../../../lib/offline/use-online";
import { useViewOnly } from "../../../lib/nav/use-view-only";
import { PUBLISH_TIMEOUT_MS } from "../../../lib/scouting/publish-confirm";
import { hubHref } from "../../../lib/nav/hubs";
import { signInHref } from "../../../lib/ui/load-failure";
import { myReports, type Bootstrap } from "../../scouting/scouting-model";
import { StationGate } from "../../scouting/station-gate";
import { useStationCoverage } from "../../scouting/use-station-coverage";
import { useAutomaticStation } from "../../scouting/use-automatic-station";
import { QuickScoutMatch, type QuickSaved } from "./quick-scout-match";
import { QuickScoutPicker, type QuickTarget } from "./quick-scout-picker";
import { closeQuery, pushQuery, replaceQuery, useQueryPopState, useScoutingBootstrap } from "../use-scouting-bootstrap";
import { SaveReceipt } from "../save-receipt";
import { SavedCopyBanner } from "../saved-copy-banner";
import { ScoutViewOnly } from "../scout-view-only";
import { useRobotForm } from "../use-robot-form";
import { useSaveReceipt } from "../use-save-receipt";

/**
 * Quick scout: pick a robot, watch it, save. Loads the same scouting data as the full
 * Scout form (and its copy on this phone with no signal), and hands each robot to the
 * match screen. The robot being scouted lives in the address, so a reload or a closed
 * tab comes back to the same robot with its draft, and the phone's Back button returns
 * from a robot to the list.
 */
export function QuickScoutClient({ orgId }: { orgId: string }) {
  const eventKey = useSearchParams().get("eventKey");
  return <ScopedQuickScout key={`${orgId}:${eventKey ?? "active"}`} orgId={orgId} requestedEventKey={eventKey} />;
}

function ScopedQuickScout({ orgId, requestedEventKey }: { orgId: string; requestedEventKey: string | null }) {
  const params = useSearchParams();
  const pathname = usePathname() ?? "/scout/match";
  // The robot lives in the address so a reload comes back to it, but it changes with a
  // shallow history update, never a router navigation: at a venue with no signal a
  // navigation would ask the server for the page and fail.
  const [target, setTarget] = useState<QuickTarget | null>(() => {
    const matchKey = params.get("matchKey");
    const teamKey = params.get("teamKey");
    return matchKey && teamKey ? { matchKey, teamKey } : null;
  });
  const matchKey = target?.matchKey ?? "";
  const teamKey = target?.teamKey ?? "";
  const online = useOnline();
  // View only (0715): no form to fill. The server refuses their reports anyway.
  const viewOnly = useViewOnly(orgId);
  const { data, status, fromCache, cachedAt, failure, retry, replace } = useScoutingBootstrap(orgId, requestedEventKey);
  const [deviceSaves, setDeviceSaves] = useState<Array<QuickSaved & { user?: string }>>([]);
  const savedHere = useMemo(() => deviceSaves.filter(row => row.eventKey === data?.eventKey && row.user === data?.scoutIdentity?.userId),
    [deviceSaves, data?.eventKey, data?.scoutIdentity?.userId]);
  const stations = useStationCoverage(orgId, data, savedHere, online, !viewOnly);
  const mine = useMemo(() => myReports(data, [...stations.localReports, ...savedHere.map(row => ({ ...row, id: row.clientId }))]),
    [data, stations.localReports, savedHere]);
  const watched = useMemo(() => new Set(mine.flatMap(row => row.type === "match" && row.matchKey ? [row.matchKey] : [])), [mine]);
  const { receipt, show: showReceipt, retry: retrySend, clear: clearReceipt } = useSaveReceipt<QuickTarget & { label: string }>(orgId);
  const [creatingForms, setCreatingForms] = useState(false);
  const [formsNote, setFormsNote] = useState<string | null>(null);

  const open = useCallback(
    (next: QuickTarget) => {
      clearReceipt();
      setTarget(next);
      pushQuery(pathname, { matchKey: next.matchKey, teamKey: next.teamKey });
    },
    [pathname, clearReceipt],
  );
  const closeRobot = useCallback(() => {
    setTarget(null);
    closeQuery(pathname, { matchKey: null, teamKey: null });
  }, [pathname]);
  const schema = useMemo(() => data?.schemas.find((candidate) => candidate.type === "match") ?? null, [data]);
  const ownTeamKey = data?.teamNumber ? `frc${data.teamNumber}` : null;
  const automatic = useAutomaticStation({
    matches: data?.matches ?? [], assignments: data?.assignments ?? [], coverage: stations.coverage, ownTeamKey,
    select(next, first) {
      if (first) open(next);
      else { setTarget(next); replaceQuery(pathname, { matchKey: next.matchKey, teamKey: next.teamKey }); }
    },
    close: closeRobot,
  });
  const stopAutomatic = automatic.stop;
  // Forward resumes the exact robot in history, not an interrupted automatic search.
  useQueryPopState(useCallback((query: URLSearchParams) => {
    stopAutomatic();
    const nextMatch = query.get("matchKey"), nextTeam = query.get("teamKey");
    setTarget(nextMatch && nextTeam ? { matchKey: nextMatch, teamKey: nextTeam } : null);
  }, [stopAutomatic]));
  const selectedMatch = data?.matches?.find(match => match.matchKey === matchKey);
  const draftKey = scoutDraftStorageKey({
    userId: data?.scoutIdentity?.userId,
    orgId,
    eventKey: data?.eventKey ?? "",
    entryType: "match",
    matchKey,
    teamKey,
  });
  const earlier = useMemo(
    () =>
      target && data
        ? mine.find((entry) => entry.type === "match" && entry.matchKey === target.matchKey && entry.teamKey.toLowerCase() === target.teamKey.toLowerCase()) ?? null
        : null,
    [data, mine, target],
  );
  // The form this robot was started on (or filed under), not always the newest one.
  const form = useRobotForm({ orgId, live: schema, draftKey, earlier, target: target ? `${matchKey}|${teamKey}` : null });

  const resume = useMemo(() => {
    if (!data?.eventKey || !data.scoutIdentity?.userId) return null;
    const draft = readActiveScoutDraft({ userId: data.scoutIdentity.userId, orgId, eventKey: data.eventKey });
    if (!draft || draft.type !== "match" || !draft.matchKey.startsWith(`${data.eventKey}_`)) return null;
    const context = scoutContext({ matches: data.matches ?? [], matchKey: draft.matchKey, teamKey: draft.teamKey });
    return { matchKey: draft.matchKey, teamKey: draft.teamKey, label: context ? describeScoutContext(context) : draft.teamKey };
    // Re-read when the robot changes: saving clears the draft it pointed at.
  }, [data, orgId, matchKey, teamKey]);

  const next = receipt && data ? nextScoutTarget({
      matches: data.matches ?? [],
      assignments: data.assignments ?? [],
      savedMatchKey: receipt.matchKey,
      savedTeamKey: receipt.teamKey,
      ownTeamKey,
      done: (nextMatch, nextTeam) =>
        stations.coverage.state(nextMatch, nextTeam) !== "available" ||
        watched.has(nextMatch),
    }) : null;

  function saved(entry: QuickSaved) {
    if (!data) return;
    setDeviceSaves(rows => [...rows.filter(row => row.clientId !== entry.clientId), { ...entry, user: data.scoutIdentity?.userId }]);
    const context = scoutContext({ matches: data.matches ?? [], matchKey: entry.matchKey, teamKey: entry.teamKey });
    showReceipt({
      clientId: entry.clientId,
      label: context ? describeScoutContext(context) : entry.teamKey,
      matchKey: entry.matchKey, teamKey: entry.teamKey,
    });
    closeRobot();
  }

  async function createStarterForms() {
    setCreatingForms(true);
    setFormsNote(null);
    try {
      const response = await fetch("/api/scouting/schemas", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId, action: "ensure_defaults", ...(requestedEventKey ? { eventKey: requestedEventKey } : {}) }),
        signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
      });
      const body = (await response.json().catch(() => null)) as (Bootstrap & { error?: string }) | null;
      if (!response.ok || !body || !Array.isArray(body.schemas)) throw new Error(body?.error ?? "The starter form could not be created.");
      replace(body);
    } catch (error) {
      setFormsNote(error instanceof Error ? error.message : "The starter form could not be created. Try again.");
    } finally {
      setCreatingForms(false);
    }
  }

  const entryHref = (extra: Record<string, string> = {}) =>
    `/scout/entry?${new URLSearchParams({ orgId, ...(data?.eventKey ? { eventKey: data.eventKey } : {}), ...extra }).toString()}`;
  const homeHref = `/scout?${new URLSearchParams({ orgId }).toString()}`;

  if (viewOnly) return <ScoutViewOnly what="match reports" homeHref={homeHref} />;

  if (status === "loading" && !data) {
    return (
      <div className="qs-shell" aria-busy="true">
        <p className="sr-only">Loading your matches…</p>
        <Skeleton height={56} />
        <Skeleton height={140} />
        <Skeleton height={220} />
      </div>
    );
  }

  if (status === "failed" || !data) {
    const copy = loadFailedCopy(failure ?? (online ? "server" : "offline"));
    return (
      <div className="qs-shell">
        <EmptyState title="Scouting didn’t load" description={copy.description}>
          {copy.action === "retry" ? (
            <Button variant="primary" type="button" onClick={retry}>
              Try again
            </Button>
          ) : copy.action === "sign-in" ? (
            <Button as="a" variant="primary" href={signInHref(`${pathname}?${params.toString()}`)}>
              Sign in again
            </Button>
          ) : null}
        </EmptyState>
      </div>
    );
  }

  if (!data.eventKey) {
    return (
      <div className="qs-shell">
        <EmptyState
          badge="Needs setup"
          badgeTone="setup"
          title="Your team hasn’t picked an event yet"
          description={data.canManageSchemas ? "Set the event you are at, and its match schedule shows up here." : "A scouting lead sets the event. Once they do, your matches show up here."}
        >
          {data.canManageSchemas ? (
            <Button as="a" variant="primary" href={hubHref("/competition", "command", orgId)}>
              Set active event
            </Button>
          ) : null}
        </EmptyState>
      </div>
    );
  }

  if (!schema) {
    return (
      <div className="qs-shell">
        <EmptyState
          badge="Needs setup"
          badgeTone="setup"
          title="No match form yet"
          description={data.canManageSchemas ? "Start with the season’s starter form. You can change any question later in the form builder." : "A scouting lead publishes the match form. Ask them, then come back."}
        >
          {data.canManageSchemas ? (
            <Button variant="primary" type="button" disabled={creatingForms || !online} onClick={() => void createStarterForms()}>
              {creatingForms ? "Creating…" : "Use the starter form"}
            </Button>
          ) : null}
        </EmptyState>
        {formsNote ? <p className="qs-message" role="alert">{formsNote}</p> : null}
      </div>
    );
  }

  if (matchKey && teamKey) {
    return (
      <div className="qs-shell is-live">
        {fromCache ? <SavedCopyBanner failure={failure} cachedAt={cachedAt} onRetry={retry} /> : null}
        <StationGate key={data.scoutIdentity?.userId} userId={data.scoutIdentity?.userId} orgId={orgId} eventKey={data.eventKey} matchKey={matchKey} teamKey={teamKey}
          online={online} state={stations.coverage.state(matchKey, teamKey)} ready={stations.localReady && form?.kind === "ready"}
          lineupMismatch={selectedMatch && excludedByLineup(selectedMatch, teamKey)}
          onAutomaticResult={automatic.resultFor(matchKey, teamKey)}
          askToEdit={form?.kind === "ready" && form.from === "earlier"}
          correctionId={form?.kind === "ready" && form.clientId === earlier?.clientId ? form.clientId : null} onBack={closeRobot}>
        {form?.kind === "ready" ? (
          <QuickScoutMatch
            key={`${matchKey}|${teamKey}|${form.schema.id}`}
            orgId={orgId}
            data={data}
            form={form}
            matchKey={matchKey}
            teamKey={teamKey}
            ownTeamKey={ownTeamKey}
            fullFormHref={entryHref({ matchKey, teamKey })}
            onSaved={saved}
            onChangeRobot={closeRobot}
          />
        ) : (
          <div aria-busy="true">
            <p className="qs-message" role="status">Opening the form this robot was started on…</p>
            <Skeleton height={220} />
          </div>
        )}
        </StationGate>
      </div>
    );
  }

  return (
    <div className="qs-shell">
      <header className="qs-head">
        <p className="qs-eyebrow">{data.eventName ?? data.eventKey}</p>
        <h1>Scout a match</h1>
        {fromCache ? <SavedCopyBanner failure={failure} cachedAt={cachedAt} onRetry={retry} /> : null}
      </header>

      {receipt ? (
        <SaveReceipt
          title={`Saved ${receipt.label}`}
          status={receipt.status}
          needsALookHref={`${entryHref()}#needs-a-look`}
          onRetry={retrySend}
        >
          {next?.teamKey ? (
            <Button variant="primary" type="button" className="qs-next" onClick={() => automatic.start(next)}>
              Next: {next.teamKey.replace(/^frc/, "")} · {next.matchLabel}
              {next.stationLabel ? ` · ${next.stationLabel}` : ""}
            </Button>
          ) : null}
        </SaveReceipt>
      ) : null}

      {automatic.notice ? <p role="status" className="qs-message">{automatic.notice}</p> : null}
      <QuickScoutPicker
        key={receipt?.clientId ?? "start"}
        data={data}
        coverage={stations.coverage}
        watched={watched}
        resume={receipt ? null : resume}
        focusMatchKey={next?.matchKey ?? null}
        ownTeamKey={ownTeamKey}
        onPick={next => { automatic.clear(); open(next); }}
        onAutomaticPick={stations.localReady ? automatic.start : undefined}
      />

      <footer className="qs-foot">
        <a href={entryHref({ scoutTab: "pit" })}>Pit scouting</a>
        <a href={entryHref()}>Full scouting form</a>
      </footer>
    </div>
  );
}

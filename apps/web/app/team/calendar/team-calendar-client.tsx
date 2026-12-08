"use client";

import { staleCopyNotice, staleCopyProps } from "../../../lib/ui/stale-copy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, EmptyState, Modal, askConfirm } from "../../../components/ui";
import { competitionCalendarLabel } from "../../../lib/events/event-planning";
import { OfflineBanner } from "../../../components/offline-banner";
import { ViewOnlyNote } from "../../../components/view-only-note";
import { FEATURE_API_TIMEOUT_MS } from "../../../lib/nav/resolve-org";
import { classifyLoadFailure, loadFailureCopy } from "../../../lib/ui/load-failure";
import {
  dayCountLabel,
  monthCellLabel,
  monthEventCountLabel,
  monthEventPeek,
} from "../../../lib/calendar/calendar-related";
import {
  filterTasksBySubteam,
  taskSummary,
  tasksByDay,
} from "../../../lib/calendar/tasks-on-calendar";
import { pickToDraft, type SchedulerPick } from "../../../lib/calendar-ai/pick";
import {
  QUEUED_ON_DEVICE,
  getFeatureSnapshot,
  isBrowserOffline,
  putFeatureSnapshot,
  queueProductWrite,
  useOnline,
} from "../../../lib/offline";
import {
  buildDayCells,
  buildMonthCells,
  buildWeekCells,
  defaultQuickAddStartsAt,
  canDeleteCalendarEvent,
  filterEventsBySubteam,
  formatAnchorLabel,
  groupEventsByDay,
  isReadonlyCalendarEvent,
  localDayKey,
  overlayItemsForDay,
  rosterToCalendarEvents,
  parseLocalDay,
  shiftAnchor,
  upcomingEvents,
  type CalendarEvent,
  type CalendarFeedScope,
  type CalendarViewMode,
  type RsvpResponse,
  type SubteamCalendarView,
} from "../../../lib/subteam-calendar";
import { AiScheduler } from "./ai-scheduler";
import {
  EventCard,
  QuickAddForm,
} from "./calendar-event-editors";
import {
  WEEKDAYS,
  dayNum,
  formatDayLabelLocal,
  fmtWhen,
  isSeriesEvent,
  type ActionBody,
  type EventPrefill,
  type RecurringEvent,
  type Tab,
} from "./calendar-model";
import { DutiesPanel, SubteamsPanel, TripPanel } from "./calendar-side-panels";
import { CalendarSyncPanel } from "./calendar-sync-panel";
import { GitHubCalendarHint } from "./github-calendar-hint";
import { DayTasks } from "./task-chip";
import { TimedCalendarGrid, timeZoneAbbreviation } from "./timed-calendar-grid";

/**
 * Every time on the calendar is shown in this device's time zone; say which (A5-04). A team
 * travelling to an event in another zone sees the times move, and now knows why. Rendered after
 * mount so the server's zone never shows.
 */
function ZoneNote() {
  const [zone, setZone] = useState<{ short: string; long: string } | null>(null);
  useEffect(() => setZone(timeZoneAbbreviation()), []);
  if (!zone?.long) return null;
  return (
    <p className="tc-muted tc-zone-note">
      Times are in {zone.long}
      {zone.short ? ` (${zone.short})` : ""}, this device&apos;s time zone.
    </p>
  );
}

function isSubteamCalendarView(value: unknown): value is SubteamCalendarView {
  if (!value || typeof value !== "object") return false;
  const status = (value as { status?: unknown }).status;
  return status === "setup_required" || status === "ready";
}

async function persistTeamCalendarSnapshot(orgHint: string, data: SubteamCalendarView): Promise<void> {
  const cacheOrg = data.context.orgId?.trim() || orgHint;
  if (!cacheOrg) return;
  try {
    await putFeatureSnapshot("team-calendar", cacheOrg, data);
    if (!orgHint) await putFeatureSnapshot("team-calendar", "_", data);
  } catch {
    // Live team calendar already painted; IndexedDB is best-effort.
  }
}

export default function TeamCalendarClient({ embedded = false }: { embedded?: boolean } = {}) {
  const Root = embedded ? "section" : "main";
  const online = useOnline();
  const [view, setView] = useState<SubteamCalendarView | null>(null);
  const [error, setError] = useState("");
  const [fetchFailed, setFetchFailed] = useState(false);
  // Kept so an expired session offers sign-in instead of a Retry that cannot work.
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  /** Event currently asking "this / this and following / all events". */
  const [scopeEventId, setScopeEventId] = useState<string | null>(null);
  /** Event whose inline editor is open. */
  const [editEventId, setEditEventId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("calendar");
  const [filterSubteamId, setFilterSubteamId] = useState<string | null>(null);
  const [mode, setMode] = useState<CalendarViewMode>("week");
  /**
   * A phone opens on the list, not the week grid.
   *
   * The week grid is seven columns of a time axis. At 375px it is 640px wide
   * inside a sideways scroller, so the calendar opened on Sunday through
   * Tuesday and you dragged the grid sideways to find out when your next match
   * is. A single day fits, but a day with nothing on it is a blank screen even
   * when the week is full — which is what Friday looked like while sixteen
   * matches sat on Thursday. The list shows whatever is actually scheduled,
   * grouped by day, in the order it happens. Week is one tap away.
   *
   * This runs on mount only, so it sets the starting view and never overrides
   * a mode the reader picked. Rotating a tablet does not yank the view either.
   */
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    if (window.matchMedia("(max-width: 720px)").matches) setMode("agenda");
  }, []);
  const [anchor, setAnchor] = useState(() => new Date());
  const [quickDay, setQuickDay] = useState<string | null>(null);
  // List opens at today, as Calendar does; earlier days are one tap up.
  const [showEarlier, setShowEarlier] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [competitionKey, setCompetitionKey] = useState<string | null>(null);
  const [competitionBusy, setCompetitionBusy] = useState(false);
  const [quickHour, setQuickHour] = useState<number | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [syncScope, setSyncScope] = useState<CalendarFeedScope>("personal");
  const [syncSubteamId, setSyncSubteamId] = useState<string | null>(null);
  const [highlightDutyId, setHighlightDutyId] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<EventPrefill | null>(null);
  const viewRef = useRef<SubteamCalendarView | null>(null);
  viewRef.current = view;

  const load = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const urlOrg = params.get("orgId")?.trim() ?? "";
    const dutyId = params.get("dutyId");
    if (dutyId) {
      setHighlightDutyId(dutyId);
      setTab("duties");
    }
    if (params.get("tab") === "trip") setTab("trip");
    let hadCache = Boolean(viewRef.current);
    try {
      const cached = await getFeatureSnapshot<SubteamCalendarView>("team-calendar", urlOrg || "_");
      if (!viewRef.current && cached?.data && isSubteamCalendarView(cached.data)) {
        setView(cached.data);
        setFromCache(true);
        setCachedAt(cached.cachedAt);
        hadCache = true;
      }
    } catch {
      // IndexedDB missing or blocked; live fetch still runs.
    }
    setFetchFailed(false);
    try {
      const query = new URLSearchParams();
      if (urlOrg) query.set("orgId", urlOrg);
      query.set("scope", syncScope);
      if (syncScope === "subteam" && syncSubteamId) query.set("subteamId", syncSubteamId);
      const response = await fetch(`/api/team/calendar?${query.toString()}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
      });
      const data = (await response.json()) as SubteamCalendarView | { error?: string };
      if (response.status === 401 || response.status === 403) {
        setView(null);
        setFromCache(false);
        setCachedAt(null);
        setError("error" in data && data.error ? data.error : "Could not load the team calendar.");
        setErrorStatus(response.status);
        setFetchFailed(true);
        return;
      }
      if (!response.ok || !isSubteamCalendarView(data)) {
        if (hadCache || viewRef.current) {
          setFromCache(true);
          setError(staleCopyNotice("Calendar"));
          setFetchFailed(false);
          return;
        }
        setError("error" in data && data.error ? data.error : "Could not load the team calendar.");
        setErrorStatus(response.status);
        setFetchFailed(true);
        return;
      }
      setError("");
      setErrorStatus(null);
      setView(data);
      setFromCache(false);
      setCachedAt(null);
      await persistTeamCalendarSnapshot(urlOrg, data);
    } catch {
      if (hadCache || viewRef.current) {
        setFromCache(true);
        setError(staleCopyNotice("Calendar"));
        setFetchFailed(false);
        return;
      }
      setFetchFailed(true);
    }
  }, [syncScope, syncSubteamId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async (body: ActionBody, key: string) => {
      if (isBrowserOffline()) {
        if (body.action === "set_rsvp" && body.orgId) {
          await queueProductWrite({
            feature: "calendar_rsvp",
            orgId: String(body.orgId),
            payload: body,
          });
          setError(QUEUED_ON_DEVICE);
          return true;
        }
        setError("You're offline — that change needs a connection.");
        return false;
      }
      setBusyKey(key);
      setError("");
      try {
        const response = await fetch("/api/team/calendar", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
        });
        const data = (await response.json()) as { error?: string };
        if (!response.ok) {
          setError(data.error ?? "Action failed.");
          return false;
        }
        await load();
        return true;
      } catch {
        setError("Network error — changes were not saved.");
        return false;
      } finally {
        setBusyKey(null);
      }
    },
    [load],
  );

  const runDuty = useCallback(
    async (body: Record<string, unknown>, key: string) => {
      setBusyKey(key);
      setError("");
      try {
        const response = await fetch("/api/duties", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
        });
        const data = (await response.json()) as { error?: string };
        if (!response.ok) {
          setError(data.error ?? "Duty action failed.");
          return false;
        }
        await load();
        return true;
      } catch {
        setError("Network error — duty was not saved.");
        return false;
      } finally {
        setBusyKey(null);
      }
    },
    [load],
  );

  const ready = view?.status === "ready" ? view : null;
  const githubItems = ready?.githubCalendar?.items ?? [];
  const filtered = useMemo(
    () =>
      ready
        ? filterEventsBySubteam(
            [
              ...ready.events,
              ...(ready.tbaMatches ?? []),
              ...rosterToCalendarEvents({ duties: ready.duties, travelLegs: ready.travelLegs }),
            ],
            filterSubteamId,
          )
        : [],
    [ready, filterSubteamId],
  );
  const days = useMemo(() => groupEventsByDay(filtered), [filtered]);
  // Tasks obey the same subteam rule as events: filtering to Mechanical still
  // shows whole-team work, because that work is Mechanical's too.
  const tasks = useMemo(
    () => filterTasksBySubteam(ready?.tasks ?? [], filterSubteamId),
    [ready, filterSubteamId],
  );
  const taskDays = useMemo(() => tasksByDay(tasks), [tasks]);
  const taskDayKeys = useMemo(() => [...taskDays.keys()], [taskDays]);
  const todayKey = useMemo(() => localDayKey(new Date()), []);
  const taskCounts = useMemo(() => taskSummary(tasks, todayKey), [tasks, todayKey]);

  const listDays = useMemo(() => {
    const byDay = new Map(days.map((bucket) => [bucket.day, bucket]));
    const addEmptyDay = (day: string) => {
      if (byDay.has(day)) return;
      byDay.set(day, { day, label: formatDayLabelLocal(day), items: [] as CalendarEvent[] });
    };
    for (const item of githubItems) addEmptyDay(item.dueOn);
    // A day whose only entry is a task due still has to appear, or the list
    // silently drops the deadline.
    for (const day of taskDayKeys) addEmptyDay(day);
    const buckets = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
    if (!quickDay) return buckets;
    const focused = buckets.filter((bucket) => bucket.day === quickDay);
    const rest = buckets.filter((bucket) => bucket.day !== quickDay);
    if (focused.length === 0) {
      return [
        {
          day: quickDay,
          label: formatDayLabelLocal(quickDay),
          items: [] as CalendarEvent[],
        },
        ...rest,
      ];
    }
    return [...focused, ...rest];
  }, [days, githubItems, taskDayKeys, quickDay]);
  const earlierDays = quickDay || showEarlier ? 0 : listDays.filter((bucket) => bucket.day < todayKey).length;
  const shownDays = earlierDays ? listDays.filter((bucket) => bucket.day >= todayKey) : listDays;
  const upcoming = useMemo(() => upcomingEvents(filtered, new Date(), 6), [filtered]);
  const weekCells = useMemo(() => buildWeekCells(anchor, filtered), [anchor, filtered]);
  const dayCells = useMemo(() => buildDayCells(anchor, filtered), [anchor, filtered]);
  const monthCells = useMemo(() => buildMonthCells(anchor, filtered), [anchor, filtered]);
  const timedCells = mode === "day" ? dayCells : weekCells;
  const selectedEvent = useMemo(
    () => (selectedEventId ? filtered.find((event) => event.id === selectedEventId) ?? null : null),
    [filtered, selectedEventId],
  );
  const quickStartsAt = useMemo(
    () => defaultQuickAddStartsAt(quickDay, new Date(), quickHour),
    [quickDay, quickHour],
  );

  if (!view) {
    return (
      <Root className={`module-page tc-page${embedded ? " is-embedded" : ""}`}>
        {!embedded ? (
          <header className="app-page-header">
            <div>
              <span className="breadcrumbs">Team / Calendar</span>
              <h1>Calendar</h1>
            </div>
          </header>
        ) : null}
        <OfflineBanner feature="Calendar" fromCache={Boolean(view) && fromCache} cachedAt={cachedAt} />
        {fetchFailed ? (
          <div className="app-card tc-empty">
            {(() => {
              const kind = classifyLoadFailure({ status: errorStatus, message: error, online });
              const copy = loadFailureCopy(kind, {
                nextPath:
                  typeof window === "undefined"
                    ? null
                    : `${window.location.pathname}${window.location.search}`,
                message:
                  error || "No cached calendar on this device yet. Check your connection and try again.",
              });
              return (
                <>
                  <strong>{copy.title}</strong>
                  <p className="app-muted">{copy.description}</p>
                  <div className="tc-guide-actions">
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
                  </div>
                </>
              );
            })()}
          </div>
        ) : (
          <EmptyState soft title="Loading calendar" aria-busy />
        )}
      </Root>
    );
  }

  if (view.status === "setup_required") {
    return (
      <Root className={`module-page tc-page${embedded ? " is-embedded" : ""}`}>
        {!embedded ? (
          <header className="app-page-header">
            <div>
              <span className="breadcrumbs">Team / Calendar</span>
              <h1>Calendar</h1>
            </div>
          </header>
        ) : null}
        <OfflineBanner feature="Calendar" fromCache={fromCache} cachedAt={cachedAt} />
        <div className="app-card tc-empty">
          <strong>Choose your team</strong>
          <p className="app-muted">{view.message}</p>
          <div className="tc-guide-actions">
            <Button as="a" variant="primary" href="/workspace">
              Choose your team
            </Button>
          </div>
        </div>
      </Root>
    );
  }

  const orgId = view.context.orgId!;
  const canManage = view.context.canManage;
  // View only (0715): the calendar, without Add event / quick add.
  const viewOnly = view.context.role === "viewer";
  const busy = busyKey != null;
  const showDuties = (view.duties?.length ?? 0) > 0 || canManage;
  const showTrip = (view.travelLegs?.length ?? 0) > 0;

  const setRsvp = (eventId: string, response: RsvpResponse | null) => {
    void run({ action: "set_rsvp", orgId, id: eventId, response }, `rsvp:${eventId}`);
  };

  // Creating a task goes to /api/todos, not to the calendar's own action set.
  // One writer for tasks means RLS, notifications and the /todos page all keep
  // agreeing with each other, instead of a second copy drifting from the first.
  const addTask = async (input: { title: string; dueOn: string; subteamId: string | null }) => {
    setBusyKey("create-task");
    try {
      const response = await fetch("/api/todos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "create-todo", orgId, ...input }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Could not add that task.");
        return false;
      }
      setError("");
      await load();
      return true;
    } catch {
      setError("Could not reach the server.");
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  // Taking a suggested slot fills in the full event form and opens it. It does
  // not create anything: the person still reads the draft and presses Add.
  const usePick = (pick: SchedulerPick) => {
    setPrefill({
      nonce: Date.now(),
      ...pickToDraft(pick, view.subteams.map((st) => st.id)),
    });
    setCreateOpen(true);

  };

  const renderEventCard = (rawEvent: CalendarEvent) => {
    const event = rawEvent as RecurringEvent;
    const repeats = isSeriesEvent(event);
    return (
      <EventCard
        key={event.id}
        event={event}
        events={view.events}
        busy={busy}
        canDelete={
          (event.competitionEventKey ? view.context.canManageCompetition === true : canDeleteCalendarEvent({
            role: view.context.role,
            userId: view.context.userId,
            authorId: event.createdBy,
          })) && !isReadonlyCalendarEvent(event)
        }
        scopePrompt={scopeEventId === event.id}
        onScopePick={(scope) => {
          setScopeEventId(null);
          void run(
            { action: "delete_occurrence", orgId, id: event.id, scope },
            `del:${event.id}`,
          );
        }}
        onCancelScope={() => setScopeEventId(null)}
        canEdit={
          (event.competitionEventKey ? view.context.canManageCompetition === true : canDeleteCalendarEvent({
            role: view.context.role,
            userId: view.context.userId,
            authorId: event.createdBy,
          })) && !isReadonlyCalendarEvent(event)
        }
        editing={editEventId === event.id}
        onStartEdit={() => {
          if (event.competitionEventKey) {
            setCompetitionKey(event.competitionEventKey);
            setCreateOpen(true);
            return;
          }
          setScopeEventId(null);
          setEditEventId(event.id);
        }}
        onCancelEdit={() => setEditEventId(null)}
        onSaveEdit={(patch, scope) => {
          setEditEventId(null);
          void run(
            { action: "update_occurrence", orgId, id: event.id, scope, patch },
            `edit:${event.id}`,
          );
        }}
        onDelete={async () => {
          // A repeating meeting needs the this / following / all choice before
          // anything is removed; a one-off keeps the plain confirm.
          if (repeats) {
            setScopeEventId(event.id);
            return;
          }
          if (await askConfirm({ title: `Remove “${event.title}” from the calendar?`, body: "It comes off the team calendar for everyone. This can't be undone.", confirmLabel: "Remove event", tone: "destructive" })) {
            void run({ action: "delete_event", orgId, id: event.id }, `del:${event.id}`);
          }
        }}
        onRsvp={(response) => setRsvp(event.id, response)}
      />
    );
  };

  return (
    <Root className={`module-page tc-page${embedded ? " is-embedded" : ""}`}>
      {!embedded ? (
        <header className="app-page-header">
          <div>
            <span className="breadcrumbs">Team / Calendar</span>
            <h1>Calendar</h1>
          </div>
        </header>
      ) : null}
      <OfflineBanner feature="Calendar" fromCache={fromCache} cachedAt={cachedAt} />

      {error ? <p className="tc-error">{error}</p> : null}

      {tab !== "calendar" ? (
        <button type="button" className="tc-back" onClick={() => setTab("calendar")}>
          ← Calendar
        </button>
      ) : null}

      {tab === "duties" ? (
        <DutiesPanel
          orgId={orgId}
          duties={view.duties ?? []}
          subteams={view.subteams}
          members={view.members}
          mySubteamIds={view.mySubteamIds}
          canManage={canManage}
          busyKey={busyKey}
          highlightId={highlightDutyId}
          initialStartsAt={quickStartsAt}
          onMutate={runDuty}
        />
      ) : tab === "trip" ? (
        <TripPanel orgId={orgId} travelLegs={view.travelLegs ?? []} mySubteamIds={view.mySubteamIds} />
      ) : tab === "subteams" && canManage ? (
        <SubteamsPanel orgId={orgId} subteams={view.subteams} members={view.members} busyKey={busyKey} run={run} />
      ) : tab === "sync" ? (
        <CalendarSyncPanel
          orgId={orgId}
          subteams={view.subteams}
          feedToken={view.calendarFeed?.token ?? null}
          scope={syncScope}
          subteamId={syncSubteamId ?? ""}
          github={view.githubCalendar}
          canManage={canManage}
          onScopeChange={(next) => {
            setSyncScope(next);
            if (next !== "subteam") setSyncSubteamId(null);
          }}
          onSubteamChange={(next) => setSyncSubteamId(next || null)}
          busyKey={busyKey}
          run={run}
        />
      ) : (
        <>
          {view.subteams.length > 0 ? (
            <label className="tc-filter-select">
              Show
              <select
                value={filterSubteamId ?? ""}
                aria-label="Filter by subteam"
                onChange={(event) => setFilterSubteamId(event.target.value || null)}
              >
                <option value="">Whole team</option>
                {view.subteams.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <GitHubCalendarHint overlay={view.githubCalendar} orgId={orgId} canManage={canManage} />

          <div className="tc-toolbar">
            {!viewOnly ? <Button variant="primary" type="button" onClick={() => setCreateOpen(true)}>Add event</Button> : null}
            <div className="tc-mode" role="group" aria-label="Calendar view">
              {(["day", "week", "month", "agenda"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={mode === value ? "active" : undefined}
                  onClick={() => setMode(value)}
                >
                  {value === "agenda" ? "List" : value === "week" ? "Week" : value === "month" ? "Month" : "Day"}
                </button>
              ))}
            </div>
            {mode !== "agenda" ? (
              <div className="tc-nav-range">
                <button type="button" className="tc-icon-btn" aria-label="Previous" onClick={() => setAnchor((d) => shiftAnchor(d, mode, -1))}>
                  ‹
                </button>
                <strong>{formatAnchorLabel(anchor, mode)}</strong>
                <button type="button" className="tc-icon-btn" aria-label="Next" onClick={() => setAnchor((d) => shiftAnchor(d, mode, 1))}>
                  ›
                </button>
                <button type="button" className="tc-text-link" onClick={() => setAnchor(new Date())}>
                  Today
                </button>
              </div>
            ) : quickDay ? (
              <div className="tc-nav-range">
                <strong>List · {formatDayLabelLocal(quickDay)}</strong>
                <button type="button" className="tc-text-link" onClick={() => setQuickDay(null)}>
                  Clear day focus
                </button>
              </div>
            ) : null}
            <div className="tc-toolbar-links">
              {taskCounts.open > 0 ? (
                <a className="tc-task-summary" href="/todos">
                  {taskCounts.overdue > 0 ? (
                    <strong className="is-late">
                      {taskCounts.overdue} overdue
                    </strong>
                  ) : null}
                  {taskCounts.dueToday > 0 ? <strong>{taskCounts.dueToday} due today</strong> : null}
                  <span>
                    {taskCounts.open} task{taskCounts.open === 1 ? "" : "s"} with a due date
                  </span>
                </a>
              ) : null}
              <details className="tc-more">
                <summary>More</summary>
                <div className="tc-more-menu">
                  <button type="button" className="tc-text-link" onClick={() => setTab("sync")}>
                    Phone calendar
                  </button>
                  {showDuties ? (
                    <button type="button" className="tc-text-link" onClick={() => setTab("duties")}>
                      Duties
                    </button>
                  ) : null}
                  {showTrip ? (
                    <button type="button" className="tc-text-link" onClick={() => setTab("trip")}>
                      Trip
                    </button>
                  ) : null}
                  {canManage ? (
                    <button type="button" className="tc-text-link" onClick={() => setTab("subteams")}>
                      Subteams
                    </button>
                  ) : null}
                </div>
              </details>
            </div>
          </div>

          <div className="tc-layout">
            <section className="tc-panel tc-main">
              {mode === "agenda" ? (
                listDays.length === 0 ? (
                  <div className="tc-empty tc-list-empty">
                    <strong>Nothing scheduled</strong>
                    {viewOnly ? null : (
                      <>
                        <p className="tc-muted">Add your first event, or choose a time in Week view.</p>
                        <div className="tc-guide-actions">
                          <Button variant="secondary" type="button" onClick={() => setCreateOpen(true)}>
                            Add event
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <>
                  {earlierDays ? (
                    <button type="button" className="tc-text-link tc-show-earlier" onClick={() => setShowEarlier(true)}>
                      {`Show ${earlierDays} earlier ${earlierDays === 1 ? "day" : "days"}`}
                    </button>
                  ) : null}
                  {shownDays.length === 0 ? <p className="tc-muted">Nothing coming up.</p> : null}
                  {shownDays.map((bucket) => (
                    <div
                      key={bucket.day}
                      className={["tc-day", quickDay === bucket.day ? "focused" : ""].filter(Boolean).join(" ")}
                      id={quickDay === bucket.day ? "tc-list-focus" : undefined}
                    >
                      <h2>
                        {bucket.label}
                        <span className="tc-day-count">
                          {dayCountLabel(bucket.items.length, taskDays.get(bucket.day)?.length ?? 0)}
                        </span>
                      </h2>
                      {overlayItemsForDay(githubItems, bucket.day).map((item) => (
                        <a
                          key={item.id}
                          className="tc-github-chip"
                          href={item.href}
                          target="_blank"
                          rel="noreferrer"
                        >
                          GitHub · {item.title}
                        </a>
                      ))}
                      {(taskDays.get(bucket.day)?.length ?? 0) > 0 ? (
                        <div className="tc-task-row">
                          <DayTasks
                            tasks={taskDays.get(bucket.day) ?? []}
                            today={todayKey}
                            orgId={orgId}
                            onChanged={() => void load()}
                          />
                        </div>
                      ) : null}
                      {bucket.items.length === 0 ? (
                        // Only say nothing is scheduled when that is true. A day
                        // with a deadline on it is not an empty day.
                        (taskDays.get(bucket.day)?.length ?? 0) === 0 ? (
                          <p className="tc-muted">Nothing scheduled this day.</p>
                        ) : (
                          <p className="tc-muted">No events — but there is work due.</p>
                        )
                      ) : (
                        bucket.items.map((event) => renderEventCard(event))
                      )}
                    </div>
                  ))}
                  </>
                )
              ) : null}

              {mode === "week" || mode === "day" ? (
                <TimedCalendarGrid
                  cells={timedCells}
                  githubItems={githubItems}
                  taskDays={taskDays}
                  today={todayKey}
                  orgId={orgId}
                  onTasksChanged={() => void load()}
                  selectedEventId={selectedEventId}
                  onSelectEvent={setSelectedEventId}
                  onPickSlot={(day, hour) => {
                    setQuickDay(day);
                    setQuickHour(hour);
                    setSelectedEventId(null);
                    if (!viewOnly) setCreateOpen(true);
                  }}
                  onOpenDay={(day) => {
                    setMode("day");
                    setAnchor(parseLocalDay(day));
                    setQuickDay(day);
                    setQuickHour(null);
                  }}
                />
              ) : null}

              {mode === "month" ? (
                <div className="tc-month">
                  <div className="tc-month-head">
                    {WEEKDAYS.map((label) => (
                      <span key={label}>{label}</span>
                    ))}
                  </div>
                  <div className="tc-month-grid">
                    {monthCells.map((cell) => {
                      const github = overlayItemsForDay(githubItems, cell.day);
                      const dayTasks = taskDays.get(cell.day) ?? [];
                      const countLabel = monthEventCountLabel(
                        cell.items.length + github.length + dayTasks.length,
                      );
                      const { peeks, overflow } = monthEventPeek(
                        cell.items.map((event) => event.title),
                        github.length > 0 || dayTasks.length > 0 ? 1 : 2,
                      );
                      return (
                        <button
                          key={cell.day}
                          type="button"
                          className={[
                            "tc-month-cell",
                            cell.inMonth ? "" : "out",
                            cell.isToday ? "today" : "",
                            quickDay === cell.day ? "picked" : "",
                            cell.items.length > 0 || github.length > 0 || dayTasks.length > 0
                              ? "has-events"
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          aria-label={monthCellLabel(
                            formatDayLabelLocal(cell.day),
                            cell.items.length + github.length,
                            dayTasks.length,
                          )}
                          onClick={() => {
                            setQuickDay(cell.day);
                            setQuickHour(null);
                            setAnchor(parseLocalDay(cell.day));
                            setMode("day");
                            setSelectedEventId(cell.items[0]?.id ?? null);
                            // Jump to the add form only when the day really is
                            // empty. A day whose one entry is a task due is why
                            // the person clicked; scrolling past it hides it.
                            if (!viewOnly && cell.items.length === 0 && dayTasks.length === 0) setCreateOpen(true);
                          }}
                        >
                          <header className="tc-month-cell-head">
                            <strong>{dayNum(cell.day)}</strong>
                            {countLabel ? <span className="tc-month-count">{countLabel}</span> : null}
                          </header>
                          <ul>
                            {peeks.map((title, index) => {
                              const event = cell.items[index]!;
                              return (
                                <li
                                  key={event.id}
                                  style={{ background: event.subteamColor ?? "var(--accent)" }}
                                  title={title}
                                >
                                  {title}
                                </li>
                              );
                            })}
                            {github.slice(0, 1).map((item) => (
                              <li key={item.id} className="tc-github-peek" title={item.title}>
                                GitHub · {item.title}
                              </li>
                            ))}
                            {dayTasks.slice(0, 1).map((task) => (
                              <li key={task.id} className="tc-task-peek" title={task.title}>
                                ☐ {task.title}
                              </li>
                            ))}
                            {dayTasks.length > 1 ? (
                              <li className="more">
                                +{dayTasks.length - 1} task{dayTasks.length - 1 === 1 ? "" : "s"} due
                              </li>
                            ) : null}
                            {overflow > 0 ? <li className="more">+{overflow}</li> : null}
                          </ul>
                          {cell.items.length === 0 &&
                          github.length === 0 &&
                          dayTasks.length === 0 &&
                          cell.inMonth ? (
                            <span className="tc-month-empty">Add</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {selectedEvent && mode !== "agenda" ? (
                <div className="tc-selected">{renderEventCard(selectedEvent)}</div>
              ) : null}
            </section>

            <aside className="tc-panel">
              {viewOnly ? <ViewOnlyNote /> : null}
              <Modal open={createOpen && !viewOnly} onClose={() => { if (!busy && !competitionBusy) { setCreateOpen(false); setCompetitionKey(null); setPrefill(null); setQuickDay(null); setQuickHour(null); } }} title={competitionKey ? "Competition details" : "Add to calendar"} className="tc-create-dialog" scrollBody>
              {error ? <p {...staleCopyProps(error, "tc-muted")}>{error}</p> : null}
              <div id="tc-quick-add">
                <QuickAddForm
                  orgId={orgId}
                  subteams={view.subteams}
                  events={view.events}
                  filterSubteamId={filterSubteamId}
                  initialStartsAt={quickStartsAt}
                  prefill={prefill}
                  attendanceEvents={view.attendanceEvents}
                  practiceSessions={view.practiceSessions}
                  busy={busy}
                  initialCompetitionKey={competitionKey}
                  onCompetitionSaved={() => { void load(); }}
                  onCompetitionBusy={setCompetitionBusy}
                  run={run}
                  addTask={addTask}
                  onCancel={() => {
                    if (busy || competitionBusy) return;
                    setCreateOpen(false);
                    setCompetitionKey(null);
                    setPrefill(null);
                    setQuickDay(null);
                    setQuickHour(null);
                  }}
                  onDone={() => {
                    setQuickDay(null);
                    setQuickHour(null);
                    setCreateOpen(false);
                    setCompetitionKey(null);
                    setPrefill(null);
                  }}
                />
              </div>


              </Modal>
              <h2>Coming up</h2>
              <ZoneNote />
              {upcoming.length === 0 ? <p className="tc-muted">Nothing scheduled yet.</p> : <ul className="tc-upcoming">
                {upcoming.map(event => <li key={event.id}><button type="button" className="tc-upcoming-btn" onClick={() => setSelectedEventId(event.id)}><strong>{event.title}</strong><span>{event.competitionEventKey ? competitionCalendarLabel(event) : fmtWhen(event.startsAt)} · {event.subteamName || "Whole team"}{event.myRsvp === "going" ? " · going" : ""}</span></button></li>)}
              </ul>}
              {canManage ? <details className="tc-find-time"><summary>Find a time</summary><AiScheduler onUse={usePick} /></details> : null}
            </aside>
          </div>
        </>
      )}
    </Root>
  );
}


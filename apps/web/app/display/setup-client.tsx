"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ActionMenu, EmptyState, PageHeader, Button, Modal, TextBlockSkeleton, askConfirm } from "../../components/ui";
import {
  PRESET_META,
  PRESET_WIDGETS,
  type DisplayStagePayload,
  type DisplayWidget,
  type DisplayWidgetType,
} from "../../lib/display";
import {
  DISPLAY_EVENT_BOARD_ID,
  DISPLAY_EVENT_BOARD_NAME,
  DISPLAY_TOKEN_LIST_LIMIT,
  displaySetupStep,
} from "../../lib/display/display-related";
import { hubHref } from "../../lib/nav/hubs";
import { fetchProductSession } from "../../lib/nav/product-session";
import { getFeatureSnapshot, putFeatureSnapshot } from "../../lib/offline/feature-cache";
import { strategyCanSync } from "../../lib/strategy/strategy-related";
import { classifyLoadFailure, loadFailureCopy } from "../../lib/ui/load-failure";
import { DisplayWidgetEditor } from "./display-widget-editor";
import { EventBoardCard } from "./event-board-card";
import { TvLinkPanel } from "./tv-link-panel";
import {
  MATCH_WALL,
  boardWallTheme, wallTheme, type WallTheme,
  streamOnBoard,
  WIDGET_LABEL,
  fromGridLayout,
  isWidgetType,
  layoutProblem,
  matchesPreset,
  normalizeWidgets,
  toGridLayout,
} from "../../lib/display/widget-layout";
import { parseYouTubeEmbed } from "../../lib/youtube";

type Board = {
  id: string;
  name: string;
  preset: string;
  widgets: DisplayWidget[];
  updatedAt?: string;
};

type TokenRow = {
  id: string;
  boardId: string;
  label: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt?: string | null;
};

type MintedToken = {
  id: string;
  token: string;
  boardId: string;
  mode: "pit" | "stage";
};

/** The board the event board is shown through. It ignores the board's panels. */
const EVENT_BOARD_NAME = DISPLAY_EVENT_BOARD_NAME;

type BoardsAnswer = {
  boards?: Board[];
  tokens?: TokenRow[];
  activeEventKey?: string | null;
  canManage?: boolean;
  error?: string;
};

/** This device's last copy of the board list, kept with the Competition hub's snapshots. */
const BOARDS_CACHE_VARIANT = "pit-tv";

/** The event board's live preview, asked for as the page opens (in step with the board list). */
function fetchEventPreview(orgId: string): Promise<DisplayStagePayload | null> {
  return fetch(
    `/api/display/stage?orgId=${encodeURIComponent(orgId)}&boardId=${DISPLAY_EVENT_BOARD_ID}`,
    { cache: "no-store", signal: AbortSignal.timeout(8_000) },
  )
    .then((response) => (response.ok ? (response.json() as Promise<DisplayStagePayload>) : null))
    .catch(() => null);
}
/** Pair TV choice: "stage:<id>" is the event board, "pit:<id>" a board the team built. */
type PairChoice = string;

function boardSummary(board: Board): string {
  if (board.name === EVENT_BOARD_NAME) return "Opens the event board";
  const panels = fromGridLayout(board.widgets).map((type) => WIDGET_LABEL[type]);
  return panels.length ? panels.join(" · ") : "No panels";
}

/** Most recently used first, then newest made: the links a pit is actually using lead. */
function linksByUse<T extends { lastUsedAt?: string | null; createdAt?: string | null }>(tokens: T[]): T[] {
  const at = (value?: string | null) => (value ? Date.parse(value) || 0 : 0);
  return [...tokens].sort((a, b) => at(b.lastUsedAt) - at(a.lastUsedAt) || at(b.createdAt) - at(a.createdAt));
}

export default function DisplaySetup({ orgId }: { orgId: string }) {
  const [boards, setBoards] = useState<Board[]>([]);
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [activeEventKey, setActiveEventKey] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preset, setPreset] = useState("next_match");
  const [streamUrl, setStreamUrl] = useState("");
  const [tvTheme, setTvTheme] = useState<WallTheme>("system");
  const pendingBoardId = useRef<string | null>(null);
  const savingBoard = useRef(false);
  const [widgets, setWidgets] = useState<DisplayWidgetType[]>(PRESET_WIDGETS.next_match ?? []);
  const [message, setMessage] = useState("");
  const [messageOk, setMessageOk] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [fetchFailed, setFetchFailed] = useState(false);
  // Kept so an expired session offers sign-in instead of a Retry that cannot work.
  const [loadError, setLoadError] = useState("");
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [minted, setMinted] = useState<MintedToken | null>(null);
  const [showOlderLinks, setShowOlderLinks] = useState(false);
  const [pairChoice, setPairChoice] = useState<PairChoice>("");
  // null until we know: the owner briefly read "An owner or admin turns the event board on".
  const [canSync, setCanSync] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchProductSession(orgId).then((session) => {
      if (cancelled) return;
      const membership = session?.memberships?.find((entry) => entry.orgId === orgId);
      // The boards answer (canManage) wins when it has arrived.
      setCanSync((current) => current ?? strategyCanSync(membership?.role ?? session?.role));
    });
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  // True once a live answer has painted: later reloads (after a save) skip the device copy.
  const livePainted = useRef(false);
  const cachePainted = useRef(false);

  // The event board's live preview is asked for now, alongside the board list: it used to wait
  // for the list to name the board first.
  const [previewSeed, setPreviewSeed] = useState<{ orgId: string; data: Promise<DisplayStagePayload | null> } | null>(null);
  useEffect(() => {
    livePainted.current = false;
    cachePainted.current = false;
    setPreviewSeed({ orgId, data: fetchEventPreview(orgId) });
  }, [orgId]);

  const applyAnswer = useCallback((d: BoardsAnswer) => {
    setBoards(d.boards ?? []);
    setTokens(d.tokens ?? []);
    setActiveEventKey(d.activeEventKey ?? null);
    if (typeof d.canManage === "boolean") setCanSync(d.canManage);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setFetchFailed(false);
    setLoadError("");
    setErrorStatus(null);
    let settled = false;
    if (!livePainted.current) {
      // This device's last copy paints while the live list is on its way.
      void getFeatureSnapshot<BoardsAnswer>("competition", orgId, BOARDS_CACHE_VARIANT)
        .then((row) => {
          if (settled || livePainted.current || !row?.data || !Array.isArray(row.data.boards)) return;
          cachePainted.current = true;
          applyAnswer(row.data);
        })
        .catch(() => undefined);
    }
    try {
      const r = await fetch(`/api/display/boards?orgId=${encodeURIComponent(orgId)}`, {
        cache: "no-store", signal: AbortSignal.timeout(8_000),
      });
      const d = (await r.json()) as BoardsAnswer;
      settled = true;
      if (!r.ok) {
        setMessage(d.error ?? "Couldn't load the Pit TV boards.");
        setMessageOk(false);
        setFetchFailed(true);
        setErrorStatus(r.status);
        setLoadError(d.error ?? "");
        return;
      }
      livePainted.current = true;
      applyAnswer(d);
      void putFeatureSnapshot("competition", orgId, d, BOARDS_CACHE_VARIANT).catch(() => undefined);
    } catch {
      settled = true;
      if (cachePainted.current && !livePainted.current) {
        // Keep the copy on screen rather than swap it for an error page.
        setMessage("Couldn't refresh the Pit TV boards. Showing the last copy on this device.");
        setMessageOk(false);
        return;
      }
      setFetchFailed(true);
      setMessage("Network error: couldn't load the Pit TV boards.");
      setLoadError("Network error: couldn't load the Pit TV boards.");
      setMessageOk(false);
    } finally {
      setLoading(false);
    }
  }, [orgId, applyAnswer]);

  useEffect(() => {
    void load();
  }, [load]);

  const say = (text: string, ok: boolean) => {
    setMessage(text);
    setMessageOk(ok);
  };

  // The event board is shown through the board named "Event board", or any saved board: it
  // ignores the panels, so no special board type is needed.
  const eventCarrier = boards.find((board) => board.name === EVENT_BOARD_NAME) ?? boards[0] ?? null;
  const pairValue = pairChoice || (eventCarrier ? `stage:${eventCarrier.id}` : "");

  function choosePreset(value: string) {
    setPreset(value);
    setWidgets(value === "match_wall" ? [...MATCH_WALL] : normalizeWidgets(PRESET_WIDGETS[value] ?? []));
    if (value === "match_wall" && !streamUrl) setStreamUrl(streamOnBoard(boards.find(b => b.name === "Vantage Pit Stream")?.widgets ?? []));
  }

  function startNewBoard() {
    if (savingBoard.current) return;
    pendingBoardId.current = null;
    setEditingId(null);
    setName("");
    setStreamUrl("");
    setTvTheme("system");
    choosePreset("next_match");
  }

  function editBoard(board: Board) {
    if (savingBoard.current) return;
    setEditingId(board.id);
    setName(board.name);
    setPreset(board.preset);
    setStreamUrl(streamOnBoard(board.widgets));
    setTvTheme(boardWallTheme(board.widgets));
    setWidgets(fromGridLayout(board.widgets));
    document.getElementById("display-new-board")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function postBoard(body: Record<string, unknown>): Promise<{ id?: string; error?: string; ok: boolean }> {
    try {
      const r = await fetch("/api/display/boards", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId, ...body }),
        signal: AbortSignal.timeout(12_000),
      });
      const d = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
      return { ...d, ok: r.ok && Boolean(d.id) };
    } catch { return { ok: false, error: "Couldn’t confirm the board save. Your layout is still here." }; }
  }

  async function saveBoard() {
    if (!canSync || savingBoard.current || busy) return;
    const boardName = name.trim();
    if (!boardName) {
      say("Give the board a name first.", false);
      return;
    }
    const problem = layoutProblem(widgets);
    if (problem) {
      say(problem, false);
      return;
    }
    // A preset whose panels were changed is saved as custom so the TV draws exactly these panels.
    if (widgets.includes("pit_stream") && !parseYouTubeEmbed(streamUrl)) {
      say("Paste a YouTube stream link or remove the Field stream panel.", false); return;
    }
    savingBoard.current = true; setBusy(true);
    pendingBoardId.current ??= crypto.randomUUID();
    const result = await postBoard({
      id: editingId ?? pendingBoardId.current,
      name: boardName,
      preset: preset !== "custom" && !matchesPreset(widgets, preset) ? "custom" : preset,
      widgets: toGridLayout(widgets, streamUrl, tvTheme),
    });
    savingBoard.current = false; setBusy(false);
    if (!result.ok) {
      say(result.error ?? "Couldn't save the board. Try again.", false);
      return;
    }
    // Stay on the saved board so it is clear what is being edited.
    if (result.id) setEditingId(result.id);
    say(editingId ? `Saved changes to "${boardName}".` : `Saved "${boardName}".`, true);
    await load();
  }

  async function turnOnEventBoard() {
    if (!canSync) return;
    setBusy(true);
    const result = await postBoard({
      name: EVENT_BOARD_NAME,
      preset: "event_command",
      widgets: toGridLayout(PRESET_WIDGETS.event_command ?? []),
    });
    setBusy(false);
    if (!result.ok) {
      say(result.error ?? "Couldn't turn on the event board. Try again.", false);
      return;
    }
    say("Event board is on. Open it fullscreen, or get a TV link for the pit TV.", true);
    await load();
  }

  async function duplicateBoard(board: Board) {
    if (!canSync) return;
    const copyName = `${board.name} copy`;
    const result = await postBoard({ name: copyName, preset: board.preset, widgets: toGridLayout(fromGridLayout(board.widgets), streamOnBoard(board.widgets)) });
    if (!result.ok) {
      say(result.error ?? "Couldn't copy the board.", false);
      return;
    }
    say(`Made "${copyName}".`, true);
    await load();
    editBoard({ ...board, id: result.id ?? board.id, name: copyName });
  }

  async function deleteBoard(board: Board) {
    if (!canSync) return;
    const r = await fetch("/api/display/boards", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId, boardId: board.id }),
    });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) {
      say(d.error ?? "Couldn't delete the board.", false);
      return;
    }
    if (editingId === board.id) startNewBoard();
    if (minted?.boardId === board.id) setMinted(null);
    say(`Deleted "${board.name}". Any TV showing it stops updating.`, true);
    await load();
  }

  const [tvName, setTvName] = useState("");

  async function mintToken(choice: PairChoice): Promise<boolean> {
    if (!canSync || !choice) return false;
    const [mode, boardId] = choice.split(":") as ["pit" | "stage", string];
    // A link for this board was made on this visit and is still on screen: show it again.
    // Every click used to make another live link ("Event board · Never used" three times).
    if (minted && minted.boardId === boardId && minted.mode === mode) {
      say("Here is the TV link you just made.", true);
      return true;
    }
    const board = boards.find((entry) => entry.id === boardId);
    // Named for the screen it goes on ("Pit TV", "Stands laptop"), so the list below can tell
    // links apart: they were all "Event board".
    const label = tvName.trim().slice(0, 60) || (mode === "stage" ? EVENT_BOARD_NAME : board?.name ?? "Pit TV");
    const r = await fetch("/api/display/boards", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "token", orgId, boardId, label }),
    });
    const d = (await r.json().catch(() => ({}))) as { id?: string; token?: string; error?: string };
    if (r.ok && d.token) {
      setMinted({ id: d.id ?? "", token: d.token, boardId, mode });
      // Older links for this board that no TV ever opened are turned off, so the list shows
      // the links actually in use. Links a TV has used are left alone.
      const stale = tokens.filter((t) => t.boardId === boardId && !t.revokedAt && !t.lastUsedAt && t.id !== d.id);
      for (const old of stale) {
        await fetch("/api/display/boards", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orgId, tokenId: old.id }),
        }).catch(() => undefined);
      }
      say("TV link ready. Copy it now: it is shown only once.", true);
      await load();
      return true;
    }
    say(d.error ?? "Couldn't make a TV link. Try again.", false);
    return false;
  }

  const [tvSheetOpen, setTvSheetOpen] = useState(false);

  // "Get a TV link" makes the Event board's link at once and shows it in a sheet with the QR code
  // and how to put it on a TV. It used to scroll to a second form 600px down with its hint at the
  // top of the page. Unused older links for the board are turned off as the new one is made, so
  // the list does not fill with identical rows.
  async function getEventTvLink(boardId: string) {
    setPairChoice(`stage:${boardId}`);
    if (await mintToken(`stage:${boardId}`)) setTvSheetOpen(true);
  }

  async function revokeToken(tokenId: string, title: string) {
    if (!canSync) return;
    if (!(await askConfirm({ title: `Turn off “${title}”?`, body: "The TV using it goes blank until it gets a new link.", confirmLabel: "Turn off", tone: "destructive" }))) return;
    const r = await fetch("/api/display/boards", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId, tokenId }),
    });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    if (r.ok) {
      say("TV link turned off. Any TV using it stops updating.", true);
      await load();
    } else {
      say(d.error ?? "Couldn't turn that link off.", false);
    }
  }

  const activeTokens = tokens.filter((t) => !t.revokedAt);
  const activeTokenCount = activeTokens.length;
  const step = displaySetupStep(boards.length, activeTokenCount);
  const boardName = (id: string) => boards.find((board) => board.id === id)?.name ?? null;
  const editingBoard = editingId ? boards.find((board) => board.id === editingId) ?? null : null;

  // Retry cannot fix an expired session, so the failure decides its own action.
  const failure = fetchFailed
    ? loadFailureCopy(
        classifyLoadFailure({
          status: errorStatus,
          message: loadError,
          online: typeof navigator === "undefined" ? true : navigator.onLine,
        }),
        {
          nextPath: typeof window === "undefined" ? null : `${window.location.pathname}${window.location.search}`,
          message: loadError || "A network or server issue prevented loading. Try again.",
        },
      )
    : null;

  return (
    <main className="module-page display-setup">
      <PageHeader
        breadcrumbs={
          <>
            <a href={hubHref("/competition", "command", orgId)}>Competition</a>
            {" / "}
            <a href={hubHref("/competition", "match-checklist", orgId)}>Pit</a>
            {" / Pit TV"}
          </>
        }
        title="Pit TV"
        description="Pick what the pit TV shows, save it, then open the TV link on the TV."
      />

      {message ? (
        <p className={`display-status${messageOk ? " ok" : ""}`} role="status">
          {message}
        </p>
      ) : null}

      {failure ? (
        <EmptyState soft title={failure.title} description={failure.description}>
          {failure.primary ? (
            <Button as="a" variant="primary" href={failure.primary.href}>
              {failure.primary.label}
            </Button>
          ) : null}
          {failure.showRetry ? (
            <Button variant="secondary" type="button" onClick={() => void load()}>
              Retry
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <div className="disp-stack">
          {/* Once a TV link is live the three ticks greeted people who had done nothing yet, as if
              the page were already finished for them: say it plainly instead. */}
          {step >= 3 ? (
            <p className="disp-progress-done" role="status">
              A TV already shows a board. To add another screen, make a TV link below and name it.
            </p>
          ) : (
            <ol className="disp-progress" aria-label="Pit TV setup steps">
              <li className={step >= 1 ? "is-done" : undefined}>Pick a board</li>
              <li className={step >= 2 ? "is-done" : undefined}>Save it</li>
              <li>Open the TV link on the TV</li>
            </ol>
          )}

          {!loading && !activeEventKey ? (
            <EmptyState
              soft
              title="No event set yet"
              description="Pick the event you are at on Event day. The pit TV fills in once its schedule is in."
            >
              <Button as="a" variant="secondary" href={hubHref("/competition", "command", orgId)}>
                Open Event day
              </Button>
            </EmptyState>
          ) : null}

          {loading && !boards.length ? (
            <div className="display-empty" role="status" aria-busy="true">
              <span className="sr-only">Loading boards</span>
              <TextBlockSkeleton lines={3} />
            </div>
          ) : (
            <EventBoardCard
              orgId={orgId}
              boardId={eventCarrier?.id ?? null}
              previewSeed={previewSeed?.orgId === orgId ? previewSeed.data : null}
              canSync={canSync}
              busy={busy}
              onCreate={() => void turnOnEventBoard()}
              onGetTvLink={(boardId) => void getEventTvLink(boardId)}
            />
          )}

          {/* Folded under the recommended event board: the whole editor used to sit open right
              below it. It opens while a board is being edited. */}
          <details className="disp-build-fold" open={Boolean(editingId) || undefined}>
            <summary>Build your own board</summary>
          <section className="disp-build" aria-labelledby="disp-build-title">
            <header className="disp-section-head">
              <h2 id="disp-build-title">Build your own</h2>
              <p>{widgets.includes("pit_stream") ? "The stream stays on the right. Arrange the other tiles in the order your crew reads them on the left." : "Choose the panels yourself. Panel 1 is shown large; the rest stack beside it."}</p>
            </header>

            <label className="display-layout-choice">Starting layout
              <select value={preset} disabled={busy} onChange={event => choosePreset(event.target.value)}>
                <option value="match_wall">Match day · queue, scores and stream</option>
                {PRESET_META.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
              </select>
            </label>

            <div className="display-editor">
              <form
                id="display-new-board"
                className="display-form soft-panel"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveBoard();
                }}
              >
                {editingBoard ? (
                  <p className="disp-editing">
                    Editing: <strong>{editingBoard.name}</strong>{" "}
                    <button type="button" className="text-button" onClick={startNewBoard}>
                      Start a new board
                    </button>
                  </p>
                ) : null}
                <label>
                  Board name
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Coach TV"
                    required
                  />
                </label>

                <DisplayWidgetEditor widgets={widgets} onChange={setWidgets} disabled={busy} />
                {widgets.includes("pit_stream") ? <><label>YouTube field stream
                  <input value={streamUrl} type="url" required placeholder="https://www.youtube.com/live/…" onChange={event => setStreamUrl(event.target.value)} />
                  <small>Use the event’s watch or share link. The stream stays beside your match tiles.</small>
                </label><label>TV appearance
                  <select value={tvTheme} onChange={event => setTvTheme(wallTheme(event.target.value))}>
                    <option value="system">Follow TV system</option><option value="dark">Dark</option><option value="light">Light</option>
                  </select><small>Save here to update paired, connected screens on their next refresh.</small>
                </label></> : null}

                <div className="display-actions">
                  {canSync ? (
                    <Button variant="primary" type="submit" disabled={busy}>
                      {editingBoard ? "Save changes" : "Save board"}
                    </Button>
                  ) : (
                    <p className="app-muted">An owner or admin saves boards. You can still open a saved board fullscreen.</p>
                  )}
                  {preset !== "custom" && (preset === "match_wall" ? widgets.join() !== MATCH_WALL.join() : !matchesPreset(widgets, preset)) ? (
                    <Button variant="secondary" type="button" onClick={() => choosePreset(preset)}>
                      Undo my panel changes
                    </Button>
                  ) : null}
                </div>
              </form>

              <section className="display-preview" aria-label="How the TV will look">
                <span>HOW THE TV WILL LOOK</span>
                <h2>{name.trim() || "New board"}</h2>
                <div data-wall-theme={widgets.includes("pit_stream") ? tvTheme : undefined} className={`display-preview-grid${widgets.length > 1 ? "" : " is-single"}${widgets.includes("pit_stream") ? " is-wall" : ""}`}>
                  {widgets.includes("pit_stream") ? <>
                    {widgets.length > 1 && <div className="display-preview-stack">{widgets.filter(w => w !== "pit_stream").map(w => <article key={w}><strong>{WIDGET_LABEL[w]}</strong></article>)}</div>}
                    <article className="is-hero"><strong>Field stream</strong><small>{streamUrl ? "YouTube" : "Add a stream link"}</small></article>
                  </> : widgets.length ? (
                    <>
                      <article className="is-hero">
                        <strong>{WIDGET_LABEL[widgets[0]!]}</strong>
                        <small>
                          {widgets[0] === "next_match"
                            ? "Match, countdown, bumper colour, with us / against us"
                            : "Shown large"}
                        </small>
                      </article>
                      {widgets.length > 1 ? (
                        <div className="display-preview-stack">
                          {widgets.slice(1).map((item) => (
                            <article key={item}>
                              <strong>{isWidgetType(item) ? WIDGET_LABEL[item] : item}</strong>
                            </article>
                          ))}
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <article>
                      <strong>No panels</strong>
                      <small>Add a panel on the left</small>
                    </article>
                  )}
                </div>
              </section>
            </div>
          </section>
          </details>

          {boards.length ? (
            <section className="saved-boards" aria-labelledby="disp-saved-title">
              <header className="disp-section-head">
                <h2 id="disp-saved-title">Saved boards</h2>
              </header>
              {boards.map((board) => {
                const eventBoard = board.name === EVENT_BOARD_NAME;
                const href = `/display/pit?orgId=${encodeURIComponent(orgId)}&boardId=${board.id}`;
                // The board named "Event board" opens as the event board, not as its panels.
                const openHref = eventBoard ? href.replace("/display/pit", "/display/stage") : href;
                return (
                  <article className={`disp-board-row${editingId === board.id ? " is-editing" : ""}`} key={board.id}>
                    <div className="disp-board-text">
                      <strong>{board.name}</strong>
                      <small>{boardSummary(board)}</small>
                    </div>
                    <ActionMenu
                      label={`${board.name} actions`}
                      tone="row"
                      maxSecondary={0}
                      triggerTestId={`board-menu-${board.id}`}
                      actions={[
                        { id: "open", label: "Open the board", href: openHref, intent: "primary" },
                        ...(canSync
                          ? [
                              ...(eventBoard ? [] : [{ id: "edit", label: "Edit", onClick: () => editBoard(board) }]),
                              { id: "duplicate", label: "Duplicate", onClick: () => void duplicateBoard(board) },
                              {
                                id: "delete",
                                label: "Delete",
                                hint: "Its TV links stop working",
                                intent: "destructive" as const,
                                onClick: () => void deleteBoard(board),
                              },
                            ]
                          : []),
                      ]}
                    />
                  </article>
                );
              })}
            </section>
          ) : null}

          <section id="display-pair" className="token-panel soft-panel" aria-labelledby="disp-pair-title">
            <header className="disp-section-head">
              <h2 id="disp-pair-title">Put it on the TV</h2>
              <p>
                A TV link shows one board on a TV that isn&rsquo;t signed in. It can only show that board, and you can turn it
                off here at any time.
              </p>
            </header>

            {canSync && boards.length ? (
              <div className="display-actions disp-pair-row">
                <label>
                  Show
                  <select value={pairValue} onChange={(e) => setPairChoice(e.target.value)}>
                    {eventCarrier ? <option value={`stage:${eventCarrier.id}`}>Event board (recommended)</option> : null}
                    {boards
                      .filter((board) => board.name !== EVENT_BOARD_NAME)
                      .map((board) => (
                        <option key={board.id} value={`pit:${board.id}`}>
                          {board.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Which screen <small className="app-muted">optional</small>
                  <input
                    id="disp-tv-name"
                    value={tvName}
                    maxLength={60}
                    placeholder="e.g. Pit TV, Stands laptop"
                    onChange={(e) => setTvName(e.target.value)}
                  />
                </label>
                <Button variant="secondary" type="button" onClick={() => void mintToken(pairValue)}>
                  Make TV link
                </Button>
              </div>
            ) : null}

            {minted && !tvSheetOpen ? (
              <TvLinkPanel
                token={minted.token}
                mode={minted.mode}
                boardName={boardName(minted.boardId) ?? undefined}
                onCopied={(text) => say(text, !/couldn/i.test(text))}
              />
            ) : null}
            <Modal
              open={tvSheetOpen && Boolean(minted)}
              onClose={() => setTvSheetOpen(false)}
              title="Your TV link"
              description="Open it on the TV's laptop, cast it from a phone, or scan the code. Name it or make links for other boards under Put it on the TV."
            >
              {minted ? (
                <TvLinkPanel
                  token={minted.token}
                  mode={minted.mode}
                  boardName={boardName(minted.boardId) ?? undefined}
                  onCopied={(text) => say(text, !/couldn/i.test(text))}
                />
              ) : null}
            </Modal>

            {activeTokens.length ? (
              <div className="token-list">
                {/* The three most recently used; the rest fold away. Every link ever made was a
                    14-row list of "Turn off" buttons. */}
                {(showOlderLinks ? linksByUse(activeTokens) : linksByUse(activeTokens).slice(0, 3)).map((token) => {
                  // An event-board link rides on a saved board but shows the event board, so it
                  // must not say it shows that board ("Event board · Shows 'Coach TV'").
                  const eventLink = token.label === EVENT_BOARD_NAME || (eventCarrier != null && token.boardId === eventCarrier.id);
                  const shows = eventLink ? null : boardName(token.boardId);
                  const title = token.label && token.label !== "Pit TV" ? token.label : shows ?? "Pit TV";
                  return (
                    <div className={`token-row${token.revokedAt ? " revoked" : ""}`} key={token.id}>
                      <div>
                        <strong>{title}</strong>
                        <small>
                          {eventLink && title !== EVENT_BOARD_NAME ? `${EVENT_BOARD_NAME} · ` : ""}
                          {shows && shows !== title ? `Shows "${shows}" · ` : ""}
                          {token.lastUsedAt ? `Last used ${new Date(token.lastUsedAt).toLocaleString()}` : "Never used"}
                          {/* Two links with the same name still differ by when they were made. */}
                          {token.createdAt ? ` · Made ${new Date(token.createdAt).toLocaleDateString()}` : ""}
                        </small>
                      </div>
                      {canSync ? (
                        <button type="button" className="text-button" onClick={() => void revokeToken(token.id, title)}>
                          Turn off
                        </button>
                      ) : (
                        <span>On</span>
                      )}
                    </div>
                  );
                })}
                {activeTokens.length > 3 && !showOlderLinks ? (
                  <button type="button" className="text-button" onClick={() => setShowOlderLinks(true)}>
                    Older links ({activeTokens.length - 3}{activeTokens.length >= DISPLAY_TOKEN_LIST_LIMIT ? "+" : ""})
                  </button>
                ) : null}
                {showOlderLinks && activeTokens.length >= DISPLAY_TOKEN_LIST_LIMIT ? (
                  <small className="app-muted">Showing the newest {DISPLAY_TOKEN_LIST_LIMIT} links that are on.</small>
                ) : null}
              </div>
            ) : (
              <p className="display-empty">
                {canSync
                  ? "No TV links on yet. Make one above once a board is saved."
                  : "No TV links on yet. An owner or admin makes one."}
              </p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

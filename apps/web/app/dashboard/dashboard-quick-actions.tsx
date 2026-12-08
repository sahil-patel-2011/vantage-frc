"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Button, FormRow, Modal } from "../../components/ui";
import type { DashboardWidgetType } from "../../lib/dashboard/catalog";
import "../scouting/scouting.css";
import "./dashboard-customization.css";
import { LoadingLines } from "../../components/ui/skeleton";

const ScoutingClient = dynamic(() => import("../scouting/scouting-client"), {
  loading: () => <LoadingLines label="Loading scouting form…" />,
  ssr: false,
});

type Action = "task" | "scouting";
const ActionsContext = createContext<{
  orgId: string;
  role: string | null;
  open: (action: Action) => void;
  refresh: (type: DashboardWidgetType) => Promise<void>;
} | null>(null);

export function useDashboardActions() {
  return useContext(ActionsContext);
}

export function DashboardActionsProvider({ orgId, role, refresh, children }: {
  orgId: string;
  role: string | null;
  refresh: (type: DashboardWidgetType) => Promise<void>;
  children: ReactNode;
}) {
  const [action, setAction] = useState<Action | null>(null);
  const close = useCallback(() => setAction(null), []);
  return (
    <ActionsContext.Provider value={{ orgId, role, open: setAction, refresh }}>
      {children}
      <Modal open={action !== null} onClose={close}
        title={action === "task" ? "Add task" : "Log scouting report"}
        description="Work here without leaving your dashboard."
        className="dash-action-dialog">
        {action === "task" ? <QuickTaskForm key={orgId} orgId={orgId} onSaved={() => refresh("team_todos")} /> : null}
        {action === "scouting" ? <ScoutingClient key={orgId} orgId={orgId} embedded /> : null}
      </Modal>
    </ActionsContext.Provider>
  );
}

const TASK_CARDS = new Set<DashboardWidgetType>();
const SCOUT_CARDS = new Set<DashboardWidgetType>([
  // Not the Next match card: it was the only card on a default Home with a ••• menu, and
  // offered "Log a scouting report" and "Refresh" even when the event was over.
  "match_schedule",
  "alliance_desk",
]);

export function DashboardCardActions({ type, label }: { type: DashboardWidgetType; label: string }) {
  const actions = useContext(ActionsContext);
  const menu = useRef<HTMLDetailsElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // View only (0715): no "Add task" / "Log a scouting report" menu on Home cards.
  const canWrite = actions?.role !== "viewer";
  const offerTask = canWrite && TASK_CARDS.has(type);
  const offerScout = canWrite && SCOUT_CARDS.has(type);
  if (!actions || (!offerTask && !offerScout)) return null;
  function open(action: Action) {
    if (menu.current) {
      menu.current.open = false;
      menu.current.querySelector("summary")?.focus();
    }
    actions?.open(action);
  }
  async function refresh() {
    if (!actions || busy) return;
    if (menu.current) menu.current.open = false;
    setBusy(true);
    setMessage("");
    try {
      await actions.refresh(type);
      setMessage("Card refreshed.");
    } catch {
      setMessage("Could not refresh. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="dash-card-action-bar">
      <span role="status">{busy ? "Refreshing…" : message}</span>
      <details ref={menu} className="dash-card-actions" onKeyDown={(event) => {
        if (event.key === "Escape" && menu.current) {
          menu.current.open = false;
          menu.current.querySelector("summary")?.focus();
        }
      }}>
        <summary aria-label={`Quick actions for ${label}`}>•••</summary>
        <div className="dash-card-action-options">
          {offerTask ? <button type="button" disabled={!actions.orgId} onClick={() => open("task")}>Add task</button> : null}
          {offerScout ? <button type="button" disabled={!actions.orgId} onClick={() => open("scouting")}>Log a scouting report</button> : null}
          <button type="button" disabled={!actions.orgId || busy} onClick={() => void refresh()}>Refresh</button>
        </div>
      </details>
    </div>
  );
}

function QuickTaskForm({ orgId, onSaved }: { orgId: string; onSaved: () => Promise<void> }) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const savingRef = useRef(false);
  return (
    <form className="dash-quick-task" onSubmit={async (event) => {
      event.preventDefault();
      if (savingRef.current || !title.trim() || !orgId) return;
      savingRef.current = true;
      setBusy(true);
      setMessage("");
      setError("");
      try {
        const response = await fetch("/api/todos", {
          method: "POST", headers: { "content-type": "application/json" },
          signal: AbortSignal.timeout(15_000),
          body: JSON.stringify({ orgId, action: "create-todo", title: title.trim(), notes: notes.trim(), dueOn: dueOn || null }),
        });
        const data = await response.json();
        if (!response.ok || data.status !== "live") throw new Error(data.error || "Could not create the task.");
        setTitle(""); setNotes(""); setDueOn("");
        setMessage("Team task created.");
        try { await onSaved(); } catch { setMessage("Team task created. Refresh the card to see it."); }
      } catch (cause) {
        const uncertain = cause instanceof Error && ["TimeoutError", "AbortError", "TypeError", "SyntaxError"].includes(cause.name);
        setError(uncertain ? "Could not confirm the save. Open All tasks to check before retrying; your details are still here." : cause instanceof Error ? cause.message : "Could not confirm the save. Open All tasks to check before retrying.");
      } finally { savingRef.current = false; setBusy(false); }
    }}>
      <FormRow label="Task title"><input aria-label="Task title" required disabled={busy} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></FormRow>
      <FormRow label="Due date"><input aria-label="Due date" type="date" disabled={busy} value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></FormRow>
      <FormRow label="Notes"><textarea aria-label="Notes" disabled={busy} value={notes} onChange={(e) => setNotes(e.target.value)} /></FormRow>
      {error ? <p role="alert">{error}</p> : null}
      {error ? <a href={`/todos?orgId=${encodeURIComponent(orgId)}`}>All tasks</a> : null}
      {message ? <p role="status">{message}</p> : null}
      <Button type="submit" variant="primary" disabled={busy || !orgId}>{busy ? "Adding…" : "Add task"}</Button>
    </form>
  );
}

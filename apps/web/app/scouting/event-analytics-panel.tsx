"use client";

import { useEffect, useRef, useState } from "react";
import { Button, EmptyState, Panel, SoftBlockSkeleton } from "../../components/ui";
import { withOrgHref } from "../../lib/nav/product-nav";
import { SCOUTING_LOAD_TIMEOUT_MS } from "../../lib/scouting/load-state";
import type { EventAnalytics } from "../../lib/scouting/event-analytics";
import { apiErrorMessage } from "../../lib/ui/load-failure";
import { anySignal } from "../../lib/abort/any-signal";
import { onTeamDataChanged } from "../../lib/team-data-changed";
import { PlacementEvidencePanel } from "../strategy/placement-evidence-panel";
import "./event-analytics.css";

type Result = EventAnalytics | { status: "no_event"; orgId: string };

export function EventAnalyticsPanel({ orgId, eventKey }: { orgId: string; eventKey: string | null }) {
  const [view, setView] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [analysis, setAnalysis] = useState<{ text: string; at: Date } | null>(null);
  const [aiError, setAiError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ orgId, detail: "analytics" });
    if (eventKey) params.set("eventKey", eventKey);
    let reading = false, queued = false, lastRead = 0, lastScope = "";
    const resetAnalysis = () => {
      pending.current?.abort(); pending.current = null;
      setAnalysis(null); setAiError(""); setBusy(false);
    };
    setView(null); setError(""); resetAnalysis();
    const refresh = async () => {
      if (controller.signal.aborted || document.visibilityState === "hidden") return;
      if (reading) { queued = true; return; }
      reading = true; lastRead = Date.now();
      try {
        const response = await fetch(`/api/scouting/summary?${params}`, {
          cache: "no-store", signal: anySignal([controller.signal, AbortSignal.timeout(SCOUTING_LOAD_TIMEOUT_MS)]),
        });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) { setView(null); resetAnalysis(); }
        if (!response.ok) throw new Error(await apiErrorMessage(response) || "Scouting analytics could not load.");
        const body = await response.json() as Result;
        if (body.orgId !== orgId || (eventKey && (!("eventKey" in body) || body.eventKey !== eventKey))) throw new Error("The event changed. Refresh scouting analytics.");
        if (controller.signal.aborted) return;
        const scope = "eventKey" in body ? `${body.eventKey}:${body.canLead}` : "no_event";
        if (lastScope && scope !== lastScope) resetAnalysis();
        lastScope = scope; setView(body); setError("");
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Scouting analytics could not load.");
      } finally {
        reading = false;
        if (queued) { queued = false; void refresh(); }
      }
    };
    const resume = () => { if (!reading && Date.now() - lastRead > 5_000) void refresh(); };
    void refresh();
    const unsubscribe = onTeamDataChanged(orgId, () => void refresh());
    window.addEventListener("online", resume);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      controller.abort(); unsubscribe(); pending.current?.abort(); pending.current = null;
      window.removeEventListener("online", resume); window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [orgId, eventKey, attempt]);

  async function analyze(selectedEvent: string) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true); setAiError("");
    try {
      const response = await fetch("/api/ai-insights", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId, eventKey: selectedEvent, kind: "scouting_analytics", mode: "ai" }),
        signal: anySignal([controller.signal, AbortSignal.timeout(310_000)]) });
      if (!response.ok) {
        const denied = response.status === 403 ? await response.clone().json().catch(() => null) : null;
        if ((response.status === 401 || denied?.code === "org_access_denied") && !controller.signal.aborted) {
          // A metering policy may forbid the AI run without revoking access to the saved numbers.
          setView(null); setError("Access changed. Refresh to check your scouting permissions.");
        }
        throw new Error(await apiErrorMessage(response) || "Analysis is unavailable. Your scouting numbers are unchanged.");
      }
      const result = await response.json();
      if (result.source !== "ai" || typeof result.text !== "string" || !result.text.trim()) throw new Error("No AI analysis was returned.");
      if (!controller.signal.aborted) setAnalysis({ text: result.text, at: new Date() });
    } catch (e) {
      if (!controller.signal.aborted) setAiError(e instanceof Error ? e.message : "Analysis could not finish.");
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }

  if (error && (!view || "status" in view)) return <EmptyState title="Analytics unavailable" description={error}><Button onClick={() => setAttempt(n => n + 1)}>Refresh</Button></EmptyState>;
  if (!view) return <SoftBlockSkeleton lines={4} />;
  if ("status" in view) return <EmptyState title="No event selected" description="Choose an active event to see its scouting coverage."><Button as="a" href={withOrgHref("/competition?tab=command", orgId)}>Choose event</Button></EmptyState>;
  const hasReports = view.totals.reports + view.pit.reports > 0;
  const qualityHref = withOrgHref(`/scouting/quality?eventKey=${encodeURIComponent(view.eventKey)}`, orgId);
  return <section className="scout-analytics" aria-label="Event analytics">
    <header><div><h2>Scouting at {view.eventName || view.eventKey}</h2><p>{hasReports ? "What your team recorded at this event." : "No pit or observable match reports yet."}</p></div>
      {hasReports ? <Button type="button" variant="primary" disabled={busy} onClick={() => void analyze(view.eventKey)}>{busy ? "Analyzing…" : "Analyze"}</Button> : null}</header>
    {error ? <p role="status">Couldn’t refresh the numbers. Showing the last read. <Button variant="ghost" onClick={() => setAttempt(n => n + 1)}>Retry</Button></p> : null}
    <dl className="scout-analytics-facts">
      <div><dt>Robots watched</dt><dd>{view.totals.robots}<small>{view.totals.robotMatches} distinct robot-matches · {view.totals.reports} match reports</small></dd></div>
      <div><dt>Played match coverage</dt><dd>{view.match.playedRobots ? `${view.match.playedScouted} / ${view.match.playedRobots}` : "—"}<small>{view.match.playedRobots ? "Scheduled robots with a report" : "No played match slots yet"}</small></dd></div>
      <div><dt>Pit visits</dt><dd>{view.pit.total ? `${view.pit.visited} / ${view.pit.total}` : "—"}<small>{view.pit.reports} pit reports · {view.pit.total ? "coverage excludes your own pit" : "event roster not available"}</small></dd></div>
    </dl>
    {view.match.upcomingUnassigned > 0 ? <p>
      {view.match.upcomingUnassigned} upcoming robot {view.match.upcomingUnassigned === 1 ? "slot has" : "slots have"} no assigned scout or report.{" "}
      <a href={withOrgHref(`/scout/match?eventKey=${encodeURIComponent(view.eventKey)}`, orgId)}>See available stations</a>
    </p> : null}
    {hasReports ? <p className="app-muted">Analyze uses your team’s AI connection and credits. Opening this view does not run AI.</p> : null}
    <div aria-live="polite">{aiError && <p>{aiError}</p>}{analysis && <Panel><h3>AI analysis</h3>
      <small>As of {analysis.at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small>
      <div className="scout-analysis-text">{analysis.text}</div></Panel>}</div>
    <nav aria-label="Explore scouting evidence"><a href={qualityHref}>Review official checks</a><a href={withOrgHref("/strategy", orgId)}>Open active match strategy</a></nav>
    <PlacementEvidencePanel rows={view.placements} />
    {view.contributors.length ? <Panel><h3>{view.canLead ? "Scout contributions" : "Your contributions"}</h3>
      <p className="app-muted">Report totals include all submissions. Open a scout to see their reported robots; repeat reports for one match count once there.</p>
      <ul>{view.contributors.map(row => <li key={row.userId}><details>
        <summary><strong>{row.name}</strong> · {row.matchReports} match · {row.pitReports} pit reports</summary>
        {row.targets.length ? <ul>{row.targets.map(target => <li key={target.teamKey}>
          <strong>Team {target.teamKey.replace(/^frc/i, "")}</strong>
          <span>{target.robotMatches} {target.robotMatches === 1 ? "match" : "matches"} · {target.pitReports} pit {target.pitReports === 1 ? "report" : "reports"}</span>
        </li>)}</ul> : <p>No pit reports or observable robot-matches yet.</p>}
      </details></li>)}</ul>
    </Panel> : null}
    {view.questions.length ? <details className="scout-question-detail"><summary>Question breakdown ({view.questions.length})</summary><p className="app-muted">Each form version is counted separately. For explicitly observed counts, each scheduled robot counts once per match; conflicting counts and unsure reports are left out of the average.</p>
      <ul>{view.questions.map(q => <li key={`${q.schemaId}:${q.key}`}><div><strong>{q.label}</strong><small>{q.form} · {q.kind} · v{q.version}</small></div>
        <div><span>{q.answered}/{q.reports} reports answered · {q.subjects} {q.kind === "match" ? "robot-matches" : "robots"}</span>
          {q.measured && <small>Observed average {q.measured.mean} · range {q.measured.minimum}–{q.measured.maximum} across {q.measured.robotMatches} robot-matches</small>}
          <small>{q.agreed + q.conflicts ? `${q.agreed}/${q.agreed + q.conflicts} official checks agree` : "No official checks"}{q.lowConfidence ? ` · ${q.lowConfidence} answers marked unsure` : ""}</small></div></li>)}</ul>
    </details> : null}
  </section>;
}

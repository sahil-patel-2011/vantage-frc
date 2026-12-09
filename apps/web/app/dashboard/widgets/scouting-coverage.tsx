"use client";
import { useContext } from "react";
import type { WidgetPayload } from "../../../lib/dashboard/snapshot";
import { ActionMenu, Button } from "../../../components/ui";
import { withOrgHref } from "../../../lib/nav/product-nav";
import { WidgetsLoadedContext } from "./widgets-loaded";
import { LoadingLines } from "../../../components/ui/skeleton";

export function ScoutingCoverageCard({ payload, orgId }: { payload?: WidgetPayload; orgId: string }) {
  const hasEvent = payload?.status === "live";
  const loaded = useContext(WidgetsLoadedContext);
  const loading = !payload && !loaded;
  const unavailable = payload?.status === "unavailable" || (!payload && loaded);
  const data = payload?.data ?? {};
  const progress = (label: string, completed: unknown, total: unknown) => {
    if (typeof completed !== "number" || typeof total !== "number" || total <= 0) return null;
    return <div className="dash-coverage-progress"><div><strong>{label}</strong><span>{completed} of {total}</span></div><progress aria-label={label} value={Math.min(completed,total)} max={total} /></div>;
  };
  const href = (tab: string, kind: string) => withOrgHref(`/competition?tab=${tab}&scoutTab=${kind}${hasEvent ? "" : "&mode=free"}`, orgId);
  return <article className="dash-widget app-card dash-scout-card" aria-busy={loading}><header><h2>Scouting</h2></header>
    {loading ? <LoadingLines label="Loading scouting coverage…" /> : unavailable ? <>
      <p role="status">{payload?.message || "Scouting coverage could not load."}</p>
      <Button type="button" variant="secondary" onClick={() => window.dispatchEvent(new Event("vantage:dashboard-refresh"))}>Refresh data</Button>
    </> : <>
    {hasEvent ? <>
      {progress("Pits visited", data.pitReports, data.scheduledTeams)}
      {progress("Robots scouted so far", data.matchReports, data.matchSlots)}
      {data.scheduledTeams === 0 ? <p>No event schedule is available yet. Saved reports will appear as the schedule arrives.</p> : null}
      <p className="app-muted">{typeof data.reports === "number" ? `${data.reports} match reports` : ""}{typeof data.openDisagreements === "number" && data.openDisagreements > 0 ? ` · ${data.openDisagreements} to review` : ""}</p>
    </> : <p>Start with a pit visit, or practice scouting a match.</p>}
    {hasEvent ? <ActionMenu label="Scouting actions" className="dash-scout-card-actions" tone="row" actions={[
      { id: "match", label: "Match scout", href: href("scouting", "match") },
      { id: "analytics", label: "Event analytics", href: withOrgHref("/competition?tab=teams&sub=analytics", orgId) },
      { id: "pit", label: "Pit scout", href: href("scouting", "pit") },
      { id: "picks", label: "Open pick list", href: withOrgHref("/competition?tab=picks", orgId) },
    ]} /> : <div className="dash-scout-card-actions">
      <Button as="a" variant="secondary" href={href("scouting", "pit")}>Pit scout</Button>
      <Button as="a" variant="secondary" href={href("scouting", "match")}>Match scout</Button>
    </div>}
    </>}
  </article>;
}

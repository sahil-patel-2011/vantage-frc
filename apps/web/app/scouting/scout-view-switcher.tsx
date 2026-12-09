"use client";
import { hubHref } from "../../lib/nav/hubs";
import type { ScoutTab } from "./scouting-model";
import { ActionMenu, TabBar, type ActionSpec } from "../../components/ui";
import { scoutingQualityHref } from "../../lib/scouting/quality-navigation";
/**
 * Match and Pit stay visible. Setup, review and transfer are occasional jobs;
 * a queued offline report also gets a direct handoff on the status line.
 */
export function ScoutViewSwitcher({ tab, onChange, orgId, eventKey, embedded, lead = false, directHandoff }: {
  tab: ScoutTab; onChange: (id: ScoutTab) => void; orgId: string; eventKey?: string | null;
  embedded: boolean; lead?: boolean; directHandoff: boolean;
}) {
  const tasks: { id: ScoutTab; label: string }[] = [
    { id: "match", label: "Match" }, { id: "pit", label: "Pit" },
    ...(!embedded ? [{ id: "teams" as const, label: "Scouted teams" }] : []),
    ...(tab === "handoff" ? [{ id: "handoff" as const, label: "QR handoff" }] : []),
    ...(tab === "conflicts" ? [{ id: "conflicts" as const, label: "Disagreements" }] : []),
    ...(tab === "trust" ? [{ id: "trust" as const, label: "Scouting quality" }] : []),
  ];
  const teams = hubHref("/competition", "teams", orgId);
  const tools: ActionSpec[] = [
    { id: "analytics", label: "Event analytics", hint: "Coverage, scout contributions and AI analysis",
      href: `${teams}&sub=analytics${eventKey ? `&eventKey=${encodeURIComponent(eventKey)}` : ""}` },
    { id: "practice", label: "Practice scouting", href: `${hubHref("/competition", "scouting", orgId)}&mode=free` },
  ];
  if (!directHandoff && tab !== "handoff") tools.push({ id: "handoff", label: "QR handoff", onClick: () => onChange("handoff") });
  if (lead) {
    tools.push({ id: "forms", label: "Edit forms", href: hubHref("/competition", "forms", orgId) });
    if (tab !== "conflicts") tools.push({ id: "conflicts", label: "Review disagreements", onClick: () => onChange("conflicts") });
    if (tab !== "trust") tools.push({ id: "quality", label: "Scouting quality", href: scoutingQualityHref({ orgId, eventKey: eventKey ?? undefined }) });
  }
  if (embedded && tab === "teams") tools.push({ id: "teams", label: "Open Teams", href: teams });
  return <div className="scout-task-row">
    <TabBar className="scout-task-tabs" aria-label="Scouting task" tabs={tasks} value={tab} onChange={id => onChange(id as ScoutTab)} />
    <ActionMenu actions={tools} label="Scouting" overflowLabel="Tools" overflowOnly triggerTestId="scouting-tools" />
  </div>;
}

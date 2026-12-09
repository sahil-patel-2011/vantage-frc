import { Panel } from "../../components/ui";
import { placementEvidenceLabel, type PlacementEvidence } from "../../lib/strategy/placement-evidence";

export function PlacementEvidencePanel({ rows, briefing }: { rows?: PlacementEvidence[]; briefing?: string | null }) {
  if (!rows?.length) return null;
  return <Panel><h3>Observed placements</h3>
    {briefing && <p>{briefing}</p>}
    <p className="app-muted">From this event’s match reports, including structured placement counts shared with your team. Two scouts watching the same robot count as one match. Only paired, non-conflicting counts are used; pit demonstrations and target heights don’t establish match success. These are not points or a win forecast.</p>
    <ul>{rows.map(row => <li key={row.teamKey}><strong>Team {row.teamKey.replace(/^frc/i, "")}</strong> · {placementEvidenceLabel(row)}</li>)}</ul>
  </Panel>;
}

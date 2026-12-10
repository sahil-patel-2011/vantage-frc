export function ScoutingComparison() {
  return <section className="tour-comparison mx-section" aria-labelledby="compare-title"><div className="mx-wrap">
    <p className="field-kicker">Choosing a scouting tool</p>
    <h2 className="mx-h2" id="compare-title">What happens after the match?</h2>
    <div className="comparison-pair">
      <div><h3>Dedicated scouting tools</h3>
        <p><a href="https://lovat.app/">Lovat</a> highlights phase-aware collection, team metrics, match predictions and shared pick lists. Its <a href="https://learn.lovat.app/guides/scouting-a-match">collection guide</a> shows how a scout saves offline and transfers a report by QR.</p>
        <p><a href="https://github.com/PWNAGERobotics/ScoutingPASS">Scouting P.A.S.S.</a> focuses on configurable forms, TBA schedules and QR transfer to a team’s data repository.</p>
      </div>
      <div><h3>Vantage’s team workspace</h3>
        <p>Collect offline, compare robots, prepare a match plan and build a pick list. Then use the same team account for the pit checklist, practice calendar, Onshape setup and expense approvals.</p>
        <a className="mx-link" href="/features">See the tools in each workspace</a>
      </div>
    </div>
  </div></section>;
}

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { matchCard } from "../../lib/scouting/next-match";
import { stationCoverage } from "../../lib/scouting/station-coverage";
import { StationGate } from "./station-gate";
import { StationTiles } from "./station-tiles";

const eventKey = "2026test", matchKey = `${eventKey}_qm1`;
const card = matchCard([{ matchKey, matchNumber: 1, redAlliance: { teamKeys: ["frc1", "frc2", "frc3"] } }], 0, [], [])!;
const coverage = stationCoverage({ matches: [card.match], now: 0, online: true, local: [], scouted: [], observed: { requestedAt: 0,
  snapshot: { eventKey, orgId: "team", scouted: [{ matchKey, teamKey: "frc1" }], active: [{ matchKey, teamKey: "frc2", remainingMs: 2000 }] } } });

describe("station interfaces", () => {
  it.each([true, false])("renders accessible, selectable stations and the missing-alliance state (quick=%s)", quick => {
    const markup = renderToStaticMarkup(createElement(StationTiles, { card, quick, coverage, onPick: () => undefined }));
    expect(markup).toContain("Scout team 1, Red 1, Already scouted");
    expect(markup).toContain("Scout team 2, Red 2, Currently scouting");
    expect(markup).toContain("Scout team 3, Red 3, Available · Recommended");
    expect(markup.match(/station-occupied/g)).toHaveLength(2);
    expect(markup).not.toContain("disabled");
    expect(markup).toContain("Only some stations are published");
    expect(markup).not.toContain("Blue 1");
  });
  const props: Parameters<typeof StationGate>[0] = { orgId: "org", eventKey, matchKey, teamKey: "frc1",
    online: false, state: "reported", onBack() {}, children: "Answers go here" };
  it("doesn't recommend a second robot in a match the scout already covered", () => {
    const markup = renderToStaticMarkup(createElement(StationTiles, { card, coverage, watched: true,
      onPick() {}, onAutomaticPick() {} }));
    expect(markup).toContain("You already scouted this match");
    expect(markup).not.toContain("Recommended");
    expect(markup).not.toContain("Scout an open robot");
    expect(markup).toContain("Scout team 3, Red 3, Available");
  });
  it("explains a known duplicate before offering an override, even offline", () => {
    const markup = renderToStaticMarkup(createElement(StationGate, props));
    expect(markup).toContain("Your team already has a report");
    expect(markup).toContain("Choose another robot");
    expect(markup).toContain("Scout anyway");
    expect(markup).not.toContain("Answers go here");
  });
  it("keeps local corrections, partial offline work, and untouched suggestions distinct", () => {
    const render = (extra: Partial<typeof props>) => renderToStaticMarkup(createElement(StationGate, { ...props, ...extra }));
    expect(render({ state: "local", correctionId: "my-saved-id" })).toContain("Answers go here");
    const ownTile = render({ state: "local", correctionId: "my-saved-id", askToEdit: true });
    expect(ownTile).toContain("Edit my report");
    expect(ownTile).not.toContain("Answers go here");
    expect(render({ state: "recent" })).toContain("last coverage check");
    expect(render({ state: "unknown", lineupMismatch: true })).not.toContain("Answers go here");
    expect(render({ state: "unknown" })).toContain("Live coverage isn’t available");
    expect(render({ suggested: true })).not.toContain("Answers go here");
    expect(render({ ready: false })).not.toContain("Answers go here");
    expect(render({ matchKey: "2026other_qm1" })).not.toContain("Answers go here");
  });
});

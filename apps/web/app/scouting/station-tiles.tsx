"use client";

import type { MatchCard } from "../../lib/scouting/next-match";
import { Button } from "../../components/ui";
import { occupiedStation, recommendedStation, stationLabel, type StationCoverage, type StationTarget } from "../../lib/scouting/station-coverage";
import "./station-tiles.css";

export function StationTiles({ card, coverage, quick = false, watched = false, selected, preferredTeamKey, ownTeamKey, onPick, onAutomaticPick }: {
  card: MatchCard; coverage: StationCoverage; quick?: boolean; selected?: StationTarget;
  watched?: boolean;
  ownTeamKey?: string | null; onPick: (matchKey: string, teamKey: string) => void;
  preferredTeamKey?: string; onAutomaticPick?: (target: StationTarget) => void;
}) {
  const { matchKey } = card.match;
  const suggested = watched ? null : card.robots.find(robot => robot.teamKey === preferredTeamKey && coverage.state(matchKey, robot.teamKey) === "available")
    ?? recommendedStation(card.robots, matchKey, coverage, ownTeamKey);
  return <div className={quick ? "station-quick-rows" : "next-match-robots"} role="group" aria-label={`Robots in ${card.label}`}>
    {watched ? <p className="app-muted">You already scouted this match. Select a station to correct a report or add another observation.</p> : null}
    {suggested && onAutomaticPick ? (
      <Button type="button" variant="primary" title={suggested.assignedToYou ? "Your assigned station is open" : "Among open stations, prioritize robots with fewer reported matches"} onClick={() => onAutomaticPick({ matchKey, teamKey: suggested.teamKey })}>
        Scout an open robot in {card.label}
      </Button>
    ) : null}
    {(["red", "blue"] as const).map(alliance => {
      const robots = card.robots.filter(robot => robot.alliance === alliance);
      if (!robots.length) return null;
      return <div key={alliance} className={quick ? "qs-robots" : `next-match-row ${alliance}`} role="group" aria-label={`${alliance} alliance`}>
        {robots.map(robot => {
          const state = coverage.state(matchKey, robot.teamKey);
          const seat = `${alliance === "red" ? "Red" : "Blue"} ${robot.station}`;
          const yours = robot.assignedToYou ? " · Yours" : robot.teamKey === ownTeamKey ? " · Us" : "";
          const status = `${stationLabel[state]}${suggested === robot ? " · Recommended" : ""}`;
          const picked = selected?.matchKey === matchKey && selected.teamKey === robot.teamKey;
          return <button key={`${alliance}:${robot.station}`} type="button" data-alliance={alliance} aria-pressed={selected ? picked : undefined}
            style={{ gridColumn: robot.station }}
            className={["station-slot", quick ? `qs-robot is-${alliance}` : "next-match-robot", picked && "is-selected", robot.assignedToYou && "is-mine",
              occupiedStation(state) && "station-occupied"].filter(Boolean).join(" ")}
            aria-label={`Scout team ${robot.teamNumber}, ${seat}${yours}, ${status}`}
            onClick={() => onPick(matchKey, robot.teamKey)}>
            {quick ? <strong>{robot.teamNumber}</strong> : <b>{robot.teamNumber}</b>}
            <small>{seat}{yours}</small><small>{status}</small>
          </button>;
        })}
      </div>;
    })}
    {card.robots.length < 6 ? <p className="app-muted">{card.robots.length ? "Only some stations are published." : "The alliances aren’t published yet."} You can enter a team number below.</p> : null}
    {coverage.fresh && !coverage.presenceKnown ? <p className="app-muted">Saved reports are up to date. Live scouting status isn’t available.</p> : null}
  </div>;
}

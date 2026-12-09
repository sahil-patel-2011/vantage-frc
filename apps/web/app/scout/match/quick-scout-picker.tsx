"use client";

import { useMemo, useState } from "react";
import type { Bootstrap } from "../../scouting/scouting-model";
import { StationTiles } from "../../scouting/station-tiles";
import { occupiedStation, stationLabel as coverageLabel, type StationCoverage } from "../../../lib/scouting/station-coverage";
import {
  labelForMatchKey,
  matchCard,
  matchLabel,
  matchOpenForScouting,
  nextMatchIndex,
  orderedSchedule,
} from "../../../lib/scouting/next-match";
import { robotStation, stationLabel } from "../../../lib/scouting/scout-context";
import { normalizeTeamKey } from "../../../lib/scouting/scout-target";
import { firstOpenStation } from "../../../lib/scouting/first-open-station";

export type QuickTarget = { matchKey: string; teamKey: string };

function timeLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/**
 * Which robot to watch. Your assigned robots first, like a scouting lead's schedule;
 * then the match that is up now with all six robots; then, for a match the schedule does
 * not have, a match number and a team number.
 */
export function QuickScoutPicker({
  data,
  coverage,
  resume,
  focusMatchKey = null,
  ownTeamKey = null,
  onPick,
  onAutomaticPick,
  watched,
}: {
  data: Bootstrap;
  coverage: StationCoverage;
  resume: (QuickTarget & { label: string }) | null;
  /** After a save, the card opens on the match the "Next" button names, not back at the start. */
  focusMatchKey?: string | null;
  /** Our own robot ("frc6925"), named as such when it comes up. */
  ownTeamKey?: string | null;
  onPick(target: QuickTarget): void;
  onAutomaticPick?: (target: QuickTarget) => void;
  watched: ReadonlySet<string>;
}) {
  const schedule = useMemo(() => orderedSchedule(data.matches ?? []), [data.matches]);
  const scouted = coverage.occupiedTargets;
  const pick = (matchKey: string, teamKey: string) => onPick({ matchKey, teamKey });

  const mine = useMemo(() => {
    const now = Date.now();
    return (data.assignments ?? [])
      .map((assignment) => ({ assignment, match: schedule.find((match) => match.matchKey === assignment.matchKey) }))
      .filter(({ match }) => !match || matchOpenForScouting(match, schedule, now))
      .sort((a, b) => schedule.indexOf(a.match!) - schedule.indexOf(b.match!));
  }, [data.assignments, schedule]);

  const startIndex = useMemo(() => {
    const first = firstOpenStation(schedule, data.assignments ?? [], coverage, watched, ownTeamKey, Date.now());
    return first ? schedule.findIndex(match => match.matchKey === first.matchKey)
      : nextMatchIndex(schedule, scouted, (data.assignments ?? []).filter(a => !coverage.occupied(a.matchKey, a.teamKey)));
  }, [schedule, scouted, data.assignments, coverage, watched, ownTeamKey]);
  const [index, setIndex] = useState<number | null>(null);
  const focusIndex = focusMatchKey ? schedule.findIndex((match) => match.matchKey === focusMatchKey) : -1;
  const shown = index ?? (focusIndex >= 0 ? focusIndex : startIndex);
  const card = shown >= 0 ? matchCard(schedule, shown, scouted, data.assignments ?? []) : null;

  const [byHandMatch, setByHandMatch] = useState("");
  const [byHandTeam, setByHandTeam] = useState("");
  const byHandMatchKey = /^\d{1,3}$/.test(byHandMatch.trim()) && Number(byHandMatch) > 0 && data.eventKey ? `${data.eventKey}_qm${Number(byHandMatch.trim())}` : null;
  const byHandTeamKey = normalizeTeamKey(byHandTeam);
  // A typed match the schedule has: pick from its six robots, so a mistyped team cannot file a
  // report against a robot that never played in it (254 in Qual 33).
  const typedMatch = byHandMatchKey ? schedule.find((match) => match.matchKey === byHandMatchKey) ?? null : null;
  const typedCard = typedMatch ? matchCard(schedule, schedule.indexOf(typedMatch), scouted, data.assignments ?? []) : null;
  const typedRobots = typedCard?.robots ?? [];

  return (
    <div className="qs-picker">
      {resume ? (
        <button type="button" className="qs-resume" onClick={() => onPick(resume)}>
          <span>Pick up where you left off</span>
          <strong>{resume.label}</strong>
          <span aria-hidden="true" className="qs-chevron">›</span>
        </button>
      ) : null}

      {mine.length > 0 ? (
        <section className="qs-section" aria-labelledby="qs-mine">
          <h2 id="qs-mine">Your robots</h2>
          <ul className="qs-list">
            {mine.slice(0, 8).map(({ assignment, match }) => {
              const station = stationLabel(robotStation(match, assignment.teamKey));
              const status = coverage.state(assignment.matchKey, assignment.teamKey);
              const when = timeLabel(match?.matchTime);
              return (
                <li key={`${assignment.matchKey}|${assignment.teamKey}`}>
                  <button
                    type="button"
                    className={`qs-row${occupiedStation(status) ? " station-occupied" : ""}`}
                    onClick={() => onPick({ matchKey: assignment.matchKey, teamKey: assignment.teamKey })}
                  >
                    <span className={`qs-dot ${station?.startsWith("Blue") ? "is-blue" : station ? "is-red" : ""}`} aria-hidden="true" />
                    <span className="qs-row-main">
                      <strong>{assignment.teamKey.replace(/^frc/, "")}</strong>
                      <span>
                        {match ? matchLabel(match) : assignment.matchKey}
                        {station ? ` · ${station}` : ""}
                        {when ? ` · ${when}` : ""}
                      </span>
                    </span>
                    <span className="qs-row-end">{coverageLabel[status]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {card ? (
        <section className="qs-section" aria-labelledby="qs-match">
          <div className="qs-match-head">
            <button
              type="button"
              className="qs-step"
              aria-label="Previous match"
              disabled={card.index <= 0}
              onClick={() => setIndex(Math.max(0, card.index - 1))}
            >
              ‹
            </button>
            <h2 id="qs-match">
              {card.label}
              {timeLabel(card.match.matchTime) ? <small>{timeLabel(card.match.matchTime)}</small> : null}
            </h2>
            <button
              type="button"
              className="qs-step"
              aria-label="Next match"
              disabled={card.index >= card.total - 1}
              onClick={() => setIndex(Math.min(card.total - 1, card.index + 1))}
            >
              ›
            </button>
          </div>
          <StationTiles quick card={card} coverage={coverage} watched={watched.has(card.match.matchKey)} ownTeamKey={ownTeamKey} onPick={pick}
            onAutomaticPick={matchOpenForScouting(card.match, schedule) ? onAutomaticPick : undefined} />
        </section>
      ) : null}

      <details className="qs-section qs-byhand" open={!card && mine.length === 0}>
        <summary data-disclosure>Not on the schedule?</summary>
        <form
          className="qs-byhand-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (byHandMatchKey && byHandTeamKey && typedRobots.length < 6) onPick({ matchKey: byHandMatchKey, teamKey: byHandTeamKey });
          }}
        >
          <label>
            <span>Qualification match</span>
            <input inputMode="numeric" pattern="[0-9]*" value={byHandMatch} onChange={(event) => setByHandMatch(event.target.value)} placeholder="12" />
          </label>
          {typedRobots.length === 6 ? null : (
            <>
              <label>
                <span>Team number</span>
                <input value={byHandTeam} onChange={(event) => setByHandTeam(event.target.value)} placeholder="254" />
              </label>
              <button type="submit" className="qs-primary" disabled={!byHandMatchKey || !byHandTeamKey}>
                Scout this robot
              </button>
            </>
          )}
        </form>
        {typedCard && typedRobots.length ? (
          <StationTiles quick card={typedCard} coverage={coverage} watched={watched.has(typedCard.match.matchKey)} ownTeamKey={ownTeamKey} onPick={pick} />
        ) : byHandMatchKey && !typedMatch ? (
          <p className="qs-fineprint" role="status">
            {labelForMatchKey(byHandMatchKey) ?? "That match"} is not on this phone’s copy of the schedule. Check the number on the field screen. You can still save a report on this phone.
          </p>
        ) : (
          <p className="qs-fineprint">Type the match number and its six robots show up to pick from.</p>
        )}
      </details>
    </div>
  );
}

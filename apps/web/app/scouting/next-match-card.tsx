"use client";

import { useEffect, useMemo, useState } from "react";
import { StationTiles } from "./station-tiles";
import type { StationCoverage, StationTarget } from "../../lib/scouting/station-coverage";
import {
  type Assignment,
  type ScheduleMatch,
  type ScoutedEntry,
  matchCard,
  matchLabel,
  matchOpenForScouting,
  nextMatchIndex,
  orderedSchedule,
  scheduleIsOver,
} from "../../lib/scouting/next-match";

/**
 * The match a scout is about to watch, with its six robots as big buttons.
 *
 * Opens on your next assignment (or the next match the team has not scouted), so starting
 * a match is one tap instead of scrolling a dropdown from Qual 1. Arrows step through the
 * schedule; a tick marks robots already scouted and a star marks the ones assigned to you.
 */
export function NextMatchCard({
  coverage,
  watched,
  matches,
  scouted,
  assignments,
  matchKey,
  teamKey,
  onPick,
  onAutomaticPick,
  suggested,
  ownTeamNumber = null,
}: {
  coverage: StationCoverage;
  watched: ReadonlySet<string>;
  matches: ScheduleMatch[];
  scouted: ScoutedEntry[];
  assignments: Assignment[];
  matchKey: string;
  teamKey: string;
  onPick: (matchKey: string, teamKey: string) => void;
  onAutomaticPick?: (target: StationTarget) => void;
  suggested: boolean;
  ownTeamNumber?: number | null;
}) {
  const schedule = useMemo(() => orderedSchedule(matches), [matches]);
  const baseStart = useMemo(() => nextMatchIndex(schedule, scouted, assignments.filter(a => !coverage.occupied(a.matchKey, a.teamKey))), [schedule, scouted, assignments, coverage]);
  // The match picked for you is "Next to scout". It was labelled "Match 34 of 36 · Go to Qual 33",
  // which read as "you are on the wrong match" when Qual 33 only had our own robot left.
  const suggestedAt = suggested ? schedule.findIndex(match => match.matchKey === matchKey) : -1;
  const start = suggestedAt < 0 ? baseStart : suggestedAt;
  const [index, setIndex] = useState(start);

  // Follow a pick made elsewhere (the full list, a QR handoff, "next match" after saving).
  useEffect(() => {
    const picked = schedule.findIndex((match) => match.matchKey === matchKey);
    if (picked >= 0) setIndex(picked);
  }, [matchKey, schedule]);

  useEffect(() => {
    if (!matchKey) setIndex(start);
  }, [start, matchKey]);

  const card = matchCard(schedule, index, scouted, assignments);

  // Our own team number, to leave our robot for last: the drive team is busy playing it.
  const ownTeamKey = ownTeamNumber ? `frc${ownTeamNumber}` : null;

  if (!card) return null;

  const step = (delta: number) => setIndex((current) => Math.min(Math.max(current + delta, 0), schedule.length - 1));
  const startLabel = start >= 0 && schedule[start] ? matchLabel(schedule[start]) : null;
  // After the last match there is no "next": the card is for catching up from notes or video.
  const over = scheduleIsOver(schedule);

  // "Up next" read as the team's own next match, which Home and My Day already
  // use for something else. This card is about the next match to *watch*.
  return (
    <section className="next-match" aria-label="Pick the robot to scout">
      <header className="next-match-head">
        <button type="button" className="next-match-step" onClick={() => step(-1)} disabled={index <= 0} aria-label="Previous match">
          ‹
        </button>
        <div>
          <strong>
            {card.label}
            {/* When it is, so a scout knows how long they have. */}
            {matchClock(card.match.matchTime) ? <span className="next-match-time"> · {matchClock(card.match.matchTime)}</span> : null}
          </strong>
          <small>
            {index === start
              ? over
                ? "Every match here is played · catch up from video"
                : "Next to scout"
              : `Match ${index + 1} of ${card.total}`}
            {index !== start && startLabel ? (
              <>
                {" · "}
                <button type="button" className="next-match-jump" onClick={() => setIndex(start)}>
                  Go to {startLabel}
                </button>
              </>
            ) : null}
          </small>
        </div>
        <button
          type="button"
          className="next-match-step"
          onClick={() => step(1)}
          disabled={index >= schedule.length - 1}
          aria-label="Next match"
        >
          ›
        </button>
      </header>
      <StationTiles card={card} coverage={coverage} watched={watched.has(card.match.matchKey)} selected={{ matchKey, teamKey }} ownTeamKey={ownTeamKey} onPick={onPick}
        preferredTeamKey={suggested && matchKey === card.match.matchKey ? teamKey : undefined}
        onAutomaticPick={matchOpenForScouting(card.match, schedule) ? onAutomaticPick : undefined} />
    </section>
  );
}

function matchClock(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const time = new Date(iso);
  return Number.isNaN(time.getTime()) ? null : time.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

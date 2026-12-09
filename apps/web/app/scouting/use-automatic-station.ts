"use client";

import { useCallback, useState } from "react";
import { matchCard, type Assignment, type ScheduleMatch } from "../../lib/scouting/next-match";
import { openStationChoices, type StationCoverage, type StationTarget } from "../../lib/scouting/station-coverage";

export type AutomaticResult = "claimed" | "occupied" | "unavailable";

/** Automatic starts can move to another seat in this match; a hand-pick or resumed draft never moves. */
export function useAutomaticStation(input: {
  matches: ScheduleMatch[]; assignments: Assignment[]; coverage: StationCoverage; ownTeamKey: string | null;
  select(target: StationTarget, first: boolean): void; close(): void;
}) {
  const [attempt, setAttempt] = useState<{ target: StationTarget; remaining: string[] } | null>(null);
  const [notice, setNotice] = useState("");
  const clear = useCallback(() => { setAttempt(null); setNotice(""); }, []);
  const stop = useCallback(() => setAttempt(null), []);
  function start(preferred: StationTarget) {
    const match = input.matches.find(row => row.matchKey === preferred.matchKey);
    const card = match && matchCard([match], 0, [], input.assignments);
    const open = card ? openStationChoices(card.robots, preferred.matchKey, input.coverage, input.ownTeamKey).map(row => row.teamKey) : [];
    const teamKey = open.includes(preferred.teamKey) ? preferred.teamKey : open[0];
    if (!teamKey) { setNotice("No confirmed open station. Choose a robot from the list."); return; }
    const target = { matchKey: preferred.matchKey, teamKey };
    setNotice("");
    setAttempt({ target, remaining: open.filter(team => team !== teamKey) });
    input.select(target, true);
  }
  function resultFor(matchKey: string, teamKey: string) {
    if (!attempt || attempt.target.matchKey !== matchKey || attempt.target.teamKey !== teamKey) return undefined;
    return (result: AutomaticResult) => {
      if (result === "claimed") { setAttempt(null); return; }
      const next = result === "occupied" && attempt.remaining.find(team => input.coverage.state(matchKey, team) === "available");
      if (next) {
        const target = { matchKey, teamKey: next };
        setAttempt({ target, remaining: attempt.remaining.filter(team => team !== next) });
        input.select(target, false);
      } else {
        setAttempt(null);
        input.close();
        setNotice(result === "occupied"
          ? "Those stations are no longer open. Choose a robot to see its coverage."
          : "Live coverage couldn’t confirm an open station. Pick a robot yourself to continue.");
      }
    };
  }
  return { start, clear, stop, resultFor, notice };
}

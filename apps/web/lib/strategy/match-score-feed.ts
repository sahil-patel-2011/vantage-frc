import type { PoolClient } from "@neondatabase/serverless";
import { withSavepoint } from "@vantage/db";
import { isMatchForecastSkip } from "@vantage/prediction-strategy";
import { categorySamplesFromMatches, type PlayedMatchRow } from "../opr/alliance-results";
import { scheduledTeamKeys } from "../scouting/scheduled-stations";
import { forecastActiveMatch } from "./card-forecast";
import { updateSeasonPriors } from "./card-strength";

export type MatchScoreInputs = {
  matchKey: string; eventKey: string; season: number; level: string; startDate: string | null;
  red: unknown; blue: unknown; played: PlayedMatchRow[];
  priors: { event: string; team: string; opr: number; matches: number }[];
};

function completeSides(red: unknown, blue: unknown) {
  const sides = [red, blue].map(alliance => scheduledTeamKeys(alliance).map(key => key.toLowerCase()));
  return new Set(sides.flat()).size === 6 ? { red: sides[0]!, blue: sides[1]! } : null;
}

function eligibleRows(input: MatchScoreInputs) {
  const seen = new Set<string>();
  return input.played.flatMap(row => {
    if (row.matchKey === input.matchKey || !row.matchKey.startsWith(`${input.eventKey}_`) || seen.has(row.matchKey)) return [];
    const sides = completeSides(row.redAlliance, row.blueAlliance);
    if (!sides) return [];
    const samples = categorySamplesFromMatches([row]);
    if (samples.length !== 2) return [];
    seen.add(row.matchKey);
    return [{ ...samples[0]!, teams: sides.red }, { ...samples[1]!, teams: sides.blue }];
  });
}

/** Never infer points from win odds; an incomplete lineup isn't a 2-v-3 prediction. */
export function scoreFromFeed(input: MatchScoreInputs | null) {
  if (!input) return null;
  const sides = completeSides(input.red, input.blue);
  if (!sides) return null;
  const livePriors = updateSeasonPriors(input);
  const played = eligibleRows(input);
  const result = forecastActiveMatch({ ...input, played, ...sides, livePriors });
  return isMatchForecastSkip(result) ? null : { ...result, observedMatches: played.length / 2 };
}

export function readScoreInputs(client: PoolClient, matchKey: string) {
  return withSavepoint(client, async () => (await client.query<{ feed: MatchScoreInputs | null }>(
    "SELECT match_forecast_inputs($1::text) AS feed", [matchKey])).rows[0]?.feed ?? null, null);
}

export function tvScore(feed: MatchScoreInputs | null) {
  const score = scoreFromFeed(feed);
  return score && feed ? { matchKey: feed.matchKey, red: Math.round(score.red.total), blue: Math.round(score.blue.total),
    pRed: score.redWinProbability, observedMatches: score.observedMatches } : null;
}

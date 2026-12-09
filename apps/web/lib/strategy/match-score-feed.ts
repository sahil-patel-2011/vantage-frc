import type { PoolClient } from "@neondatabase/serverless";
import { withSavepoint } from "@vantage/db";
import { isMatchForecastSkip } from "@vantage/prediction-strategy";
import { categorySamplesFromMatches, type PlayedMatchRow } from "../opr/alliance-results";
import { scheduledTeamKeys } from "../scouting/scheduled-stations";
import { forecastActiveMatch } from "./card-forecast";
import { updateSeasonPriors } from "./card-strength";
import { eligibleCorrections, feedbackAdjustment, type FeedbackGame, type CompletedTrial } from "./feedback-calibration";

export type MatchScoreInputs = {
  matchKey: string; eventKey: string; season: number; level: string; startDate: string | null;
  red: unknown; blue: unknown; played: PlayedMatchRow[];
  priors: { event: string; team: string; opr: number; matches: number }[];
  feedback?: FeedbackGame[];
  trials?: CompletedTrial[];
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
  if (isMatchForecastSkip(result)) return null;
  const base={...result,observedMatches:played.length/2,baseline:{red:result.red.total,blue:result.blue.total,pRed:result.redWinProbability}};
  const proof=feedbackAdjustment(input.feedback ?? [],`${result.modelId}@1`);
  if (!proof) return base;
  // Category totals must still add up: only a totals-only forecast takes a scoring bias.
  const bias=result.categoriesKnown ? 0 : proof.bias;
  if (!bias && !proof.shrink) return base;
  const total=(v:number)=>Math.max(0,Math.round((v+bias)*10)/10);
  const candidate={red:total(base.red.total),blue:total(base.blue.total),pRed:base.redWinProbability+(0.5-base.redWinProbability)*proof.shrink};
  const allowed=eligibleCorrections(input.trials ?? [],`${result.modelId}@1`);
  const applied=(allowed.odds && proof.shrink!==0) || (allowed.scores && bias!==0);
  return {...base,red:{...base.red,total:allowed.scores ? candidate.red : base.red.total},blue:{...base.blue,total:allowed.scores ? candidate.blue : base.blue.total},
    redWinProbability:allowed.odds ? candidate.pRed : base.redWinProbability,
    confidence:applied ? `${base.confidence} Calibrated against pre-match calls at earlier completed events.` : base.confidence,
    calibration:{...proof,bias,candidate,applied,allowed}};
}

export function readScoreInputs(client: PoolClient, matchKey: string) {
  return withSavepoint(client, async () => (await client.query<{ feed: MatchScoreInputs | null }>(
    "SELECT calibrated_match_inputs($1::text) AS feed", [matchKey])).rows[0]?.feed ?? null, null);
}

export function tvScore(feed: MatchScoreInputs | null) {
  const score = scoreFromFeed(feed);
  return score && feed ? { matchKey: feed.matchKey, red: Math.round(score.red.total), blue: Math.round(score.blue.total),
    pRed: score.redWinProbability, observedMatches: score.observedMatches } : null;
}

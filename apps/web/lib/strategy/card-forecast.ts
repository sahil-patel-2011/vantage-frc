import {
  CARD_MARGIN_SHARE,
  CARD_SCORE_MODEL,
  forecastMatch,
  eventOpr,
  predictAllianceScores,
  isScorePredictionSkip,
  scoringForSeason,
  normalWinProbability,
  type CategorySample,
  type MatchForecast,
  type MatchForecastSkip,
  type TeamSeasonPrior,
} from "@vantage/prediction-strategy";
import { priorForEvent } from "./card-strength";

/**
 * The next-match forecast. 2026 uses the prior model when the event has a
 * start date, because that model beat the in-event card on the held-out
 * matches. A missing date does not guess which events had already ended.
 */
export function forecastActiveMatch(input: {
  season: number;
  eventKey: string;
  startDate: string | null;
  level?: string;
  red: string[];
  blue: string[];
  played: readonly CategorySample[];
  livePriors?: ReadonlyMap<string, TeamSeasonPrior>;
}): MatchForecast | MatchForecastSkip {
  const seasonPrior = input.livePriors !== undefined ? (input.livePriors.size ? input.livePriors : null)
    : input.season === 2026 ? priorForEvent(input.eventKey, input.startDate) : null;
  const knownGame = scoringForSeason(input.season).categoriesKnown;
  const complete = input.played.filter(sample => sample.auto != null && sample.teleop != null && sample.endgame != null && sample.foul != null).length;
  // A new game needn't share last year's categories. Blend this game's actual
  // scoreboard contributions only; no assumed placement levels or point values.
  if (input.livePriors?.size && (!knownGame || complete < 8 || complete * 2 < input.played.length)) {
    const ratings = new Map(eventOpr(input.played.map(sample => ({
      teamKeys: sample.teams, order: sample.order, total: sample.total, matchKey: sample.matchKey ?? String(sample.order),
    })), { decay: 1, minMatches: 1 }).map(row => [row.teamKey, row]));
    const robot = (teamKey: string) => {
      const current = ratings.get(teamKey), prior = input.livePriors!.get(teamKey);
      const n = Math.min(prior?.sameWeight ?? 0, CARD_SCORE_MODEL.seasonPriorK ?? 6), m = current?.matches ?? 0;
      return { teamKey, autoEpa: null, teleopEpa: null, endgameEpa: null,
        opr: m+n > 0 ? Math.max(0, ((current?.total ?? 0)*m + (prior?.samePoints ?? 0)*n)/(m+n)) : null };
    };
    const value = predictAllianceScores({ matchKey: input.eventKey, red: input.red.map(robot), blue: input.blue.map(robot) });
    if (!isScorePredictionSkip(value)) {
      const total = (score: number) => ({ total: score, auto: null, teleop: null, endgame: null, foul: null });
      return { modelId: "same-game-total-opr", red: total(value.redPredicted), blue: total(value.bluePredicted),
        redWinProbability: value.redWinProbability, errorBand: null, redBand: null, blueBand: null, categoriesKnown: false,
        confidence: "Total-score estimate from same-season ratings. Category estimates and measured intervals are not available." };
    }
  }
  if (!seasonPrior || !knownGame) {
    const forecast = forecastMatch({
      season: input.season,
      red: input.red,
      blue: input.blue,
      played: input.played,
      level: input.level,
    });
    if (knownGame || "skipReason" in forecast) return forecast;
    return { ...forecast, errorBand: null, redBand: null, blueBand: null,
      redLow: null, redHigh: null, blueLow: null, blueHigh: null, categoryRanges: null,
      confidence: "Estimated from posted scores in this game. Its point ranges have not been calibrated." };
  }
  const carried = forecastMatch({
    season: input.season,
    red: input.red,
    blue: input.blue,
    played: input.played,
    spec: CARD_SCORE_MODEL,
    seasonPrior,
    level: input.level,
    marginShare: CARD_MARGIN_SHARE,
  });
  if (!input.livePriors?.size || "skipReason" in carried) return carried;
  const local = forecastMatch({ season: input.season, played: input.played, red: input.red, blue: input.blue, level: input.level });
  if ("skipReason" in local) return carried;
  // Give the current event more say as these six robots actually play here.
  // Use the existing six-match prior strength, not a weight optimized on the holdout.
  const lineup = new Set([...input.red,...input.blue]);
  const appearances = input.played.reduce((n,s) => n+s.teams.filter(t => lineup.has(t)).length, 0) / lineup.size;
  const w = appearances / (appearances + (CARD_SCORE_MODEL.seasonPriorK ?? 6));
  const mix = (x: number, y: number) => Math.round((x*(1-w)+y*w)*10)/10;
  const blend = (a: MatchForecast["red"], b: MatchForecast["red"]) => {
    const piece = (x: number|null, y: number|null) => x == null || y == null ? null : mix(x,y);
    return {total:mix(a.total,b.total),auto:piece(a.auto,b.auto),teleop:piece(a.teleop,b.teleop),
      endgame:piece(a.endgame,b.endgame),foul:piece(a.foul,b.foul)};
  };
  const red = blend(carried.red,local.red), blue = blend(carried.blue,local.blue);
  const mean = input.played.reduce((n,s) => n+s.total,0)/input.played.length;
  return { modelId:"event-updated-season-opr", red, blue, categoriesKnown:carried.categoriesKnown && local.categoriesKnown,
    redWinProbability: mean>0 ? normalWinProbability(red.total-blue.total,CARD_MARGIN_SHARE*mean) : carried.redWinProbability,
    errorBand:null, redBand:null, blueBand:null, confidence:"Same-season estimate updated with this lineup’s posted results at the event." };
}

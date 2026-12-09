export type {
  Alliance,
  AllianceWinBreakdown,
  EvidenceKind,
  MatchCitation,
  MatchPrediction,
  MatchPredictionInput,
  MatchResultFact,
  PredictionFactor,
  StrategyEngineId,
  StrategyReasoningStep,
  TeamContribution,
  TeamOperationalSignal,
  TeamSeasonSignal,
} from "./types";
export * from "./signals";
export * from "./scout-ops";
export * from "./dossier";
export * from "./alliance-independence";
export * from "./season-form";
export {
  DEFAULT_ERROR_BAND,
  FIXTURE_ERROR_BAND,
  MEASURED_MODEL_SPREAD,
  MEASURED_RELATIVE_ERROR,
  errorBandForScoringLevel,
  errorBandFromMae,
  fixtureSeasonRows,
  isScorePredictionSkip,
  predictAllianceScores,
  scorePredictionMetrics,
  typicalScoreErrorCopy,
} from "./calibrated-score";
export { matchPlanFromPrediction } from "./match-plan";
export type { MatchPlan } from "./match-plan";
export type {
  AllianceScorePrediction,
  ScoreFeatureRow,
  ScorePredictionBasis,
  ScorePredictionMetrics,
  ScorePredictionSkip,
  TeamScoreFeatures,
} from "./calibrated-score";

/**
 * Per-match confidence. `calibrated-score` already uses it; exported so a
 * screen explaining *why* a prediction is uncertain bends the same arithmetic
 * the number was drawn from, rather than inventing a second opinion.
 */
export {
  ALLIANCE_CORRELATION,
  DEFAULT_MODEL_SD,
  FALLBACK_DISPERSION,
  MIN_OBSERVATIONS_FOR_MEAN,
  MAX_WIN_PROBABILITY,
  MIN_WIN_PROBABILITY,
  allianceBelief,
  describeConfidence,
  matchBelief,
  matchSdFromDistribution,
  normalCdf,
  teamVariance,
  type AllianceBelief,
  type MatchBelief,
  type TeamScoreBelief,
  type TeamVarianceBreakdown,
} from "./score-uncertainty";
export {
  CONFIDENT_MATCHES,
  MIN_MATCHES_TO_STAND_ALONE,
  canStandAlone,
  ratingsByTeam,
  ratingsFromScouting,
  combineScoutedMatchRows,
  scoutedMatchTotal,
} from "./scouting-rating";
export type {
  ScoutedMatchRow,
  ScoutedTeamRating,
  ScoutingConfidence,
} from "./scouting-rating";
export {
  MIN_MATCHES_FOR_TREND,
  pickListOrder,
  profilesFromScouting,
} from "./scouting-profile";
export type { ScoutedTeamProfile, TrendDirection } from "./scouting-profile";
export {
  allianceScoreSpread,
  lovatWinProbability,
  predictUnscoredMatch,
  standardNormalCdf,
} from "./lovat-win";
export type {
  AllianceScoreSpread,
  LovatWinPrediction,
  TeamScoreSpread,
} from "./lovat-win";
export {
  PICKLIST_METRICS,
  PICKLIST_METRIC_IDS,
  defaultPicklistWeights,
  fieldStatsFromRows,
  finiteValues,
  picklistMetricLabel,
  populationMean,
  populationStdDev,
  rankByWeightedZScores,
  scoreTeamAgainstField,
  zScore,
} from "./zscore-picklist";
export type {
  FieldStat,
  FieldStats,
  MetricWeight,
  PicklistMetricDef,
  PicklistMetricId,
  PicklistMetricSource,
  PicklistScoreBreakdown,
  RankedPicklistTeam,
  TeamMetricRow,
} from "./zscore-picklist";
export {
  PLAN_TO_ENGINE_ID,
  normalizePlanCode,
  selectStrategyEngine,
  strategyEnginePolicyForId,
  toEngineSummary,
  type StrategyEnginePolicy,
  type StrategyEngineSummary,
  type StrategyEngineTier,
} from "./engine-tier";
export { seasonWeight, seasonSampleWeight, SEASON_WEIGHTS, MAX_SEASONS_COUNTED } from "./season-weight";
export * from "./season-scale";
export * from "./team-trend";
export {
  EVENT_WIN_CURVE_SHARE,
  allianceWinProbability,
  allianceWinProbabilityForEvent,
  buildAllianceWinBreakdown,
  eventWinCurveScale,
  citeMatchResults,
  rateTeam,
} from "./alliance-outcome";
export {
  CONSISTENCY_LABEL,
  MIN_FOR_CENTRE,
  MIN_FOR_SPREAD,
  comparePick,
  describeDistribution,
  summariseDistribution,
} from "./distribution";
export type { Consistency, Distribution, PickComparison, PickNeed } from "./distribution";
export {
  DEFAULT_LOGISTIC_SCALE,
  MIN_FIT_SAMPLE,
  brierScore,
  calibrationReport,
  fitLogisticScale,
  logLoss,
  reliabilityBuckets,
  winProbabilityAt,
} from "./calibration";
export type { CalibrationReport, Outcome, ReliabilityBucket, ScaleFit } from "./calibration";
export {
  DEFAULT_SHRINKAGE_MATCHES,
  MIN_FIELD_SIZE,
  fieldCentre,
  shrinkRatings,
  shrinkageConstant,
  shrinkageNote,
} from "./shrinkage";
export type { ShrinkageConstant, ShrunkRating, TeamSample } from "./shrinkage";
export {
  SEASON_ALGORITHMS,
  algorithmForSeason,
  algorithmProvenance,
  newestAlgorithm,
} from "./season-algorithm";
export type { ResolvedAlgorithm, SeasonAlgorithm } from "./season-algorithm";
export {
  DEFENCE_SHARE_FLOOR,
  DEFENCE_SUPPRESSION,
  MIN_LEVER_GAIN_PP,
  NO_LEVERS_COPY,
  winLevers,
} from "./win-levers";
export type { LeverId, WinLever, WinLeverInput } from "./win-levers";
export {
  MIN_PEPA_SAMPLE,
  PRIVATE_EPA_PUBLIC_WEIGHT,
  PRIVATE_EPA_SCOUT_WEIGHT,
  blendPrivateEpa,
  buildComponentDifferentials,
  buildOpponentProfile,
  buildPrivateEdgeView,
  clusterPitSignals,
  cycleTimeFromObservations,
  extractCycleTimeSeconds,
  extractPitSignals,
  forecastDigitalTwin,
  linkCadToScout,
  scoutedComponentEpa,
  simulateCounterPick,
  crossSeasonVsOpponent,
  type CadScoutLink,
  type ComponentDifferential,
  type CrossSeasonNote,
  type DigitalTwinForecast,
  type OpponentProfile,
  type PitSignal,
  type PrivateEdgeView,
  type PrivateEpaResult,
  type PrivateEpaSkip,
  type ScoutCalibration,
  type ScoutComponentRates,
  type ScoutEvidenceCard,
  type ScoutMatchObservation,
} from "./private-edge";

import type {
  Alliance,
  MatchPrediction,
  MatchPredictionInput,
  PredictionFactor,
  StrategyReasoningStep,
} from "./types";
import { strategyEnginePolicyForId } from "./engine-tier";
import { buildAllianceWinBreakdown, rateTeam } from "./alliance-outcome";

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 10_000) / 10_000;
/**
 * The same number, for a person to read.
 *
 * Stored values keep four decimal places because a later comparison may need
 * them. Prose does not: "rating margin -48.5562" puts the model's internal
 * precision on a screen somebody is reading between matches.
 */
const readable = (value: number) => Math.round(value * 10) / 10;

function citeSources(
  seasons: MatchPredictionInput["seasons"],
  teamKeys: string[],
) {
  const cited = seasons.filter((signal) => teamKeys.includes(signal.teamKey));
  const sources = [...new Set(cited.map((signal) => signal.source).filter(Boolean))];
  const eventKeys = [...new Set(cited.map((signal) => signal.eventKey).filter(Boolean))];
  const matchTotal = cited.reduce((sum, signal) => sum + signal.matches, 0);
  const parts = [
    sources.length ? `sources ${sources.join("+")}` : "reference metrics",
    eventKeys.length ? `event ${eventKeys.join(", ")}` : null,
    matchTotal > 0 ? `${matchTotal} weighted team-matches` : null,
  ].filter(Boolean);
  return parts.join(", ");
}

function buildReasoningSteps(input: {
  engineId: string;
  depth: number;
  thisSeasonOnly: boolean;
  margin: number;
  scoutSample: number;
  citation: string;
  factCount: number;
  leaveOneOutCount: number;
  epaDriftCount: number;
}): StrategyReasoningStep[] {
  const steps: StrategyReasoningStep[] = [
    {
      step: 1,
      title: "Ground ratings in cached metrics",
      detail: `Use Neon last-good TBA/Statbotics signals only (${input.citation || "no linked source yet"}). Missing EPA is skipped — never invented.`,
    },
    {
      step: 2,
      title: input.thisSeasonOnly ? "Apply this-season rules" : "Apply recency season weights",
      detail: input.thisSeasonOnly
        ? "Only current-season signals contribute (prior years weight 0)."
        : "Season weights 1.0 / 0.55 / 0.30 for current / prior / two-back.",
    },
    {
      step: 3,
      title: "Blend org scout trust",
      detail:
        input.scoutSample > 0
          ? `${Math.round(input.scoutSample)} org scout observations quality-weighted into ratings (MODEL adjustments, not TBA facts).`
          : "No org scout sample on this matchup; ratings use reference metrics only.",
    },
    {
      step: 4,
      title: "Score alliance margin",
      detail: `Logistic win model on alliance rating margin ${round(input.margin)} via engine ${input.engineId} (depth ${input.depth}).`,
    },
  ];
  if (input.leaveOneOutCount > 0) {
    steps.push({
      step: steps.length + 1,
      title: "Explain leave-one-out contributions",
      detail: `${input.leaveOneOutCount} leave-one-out Δp attributions surface each robot's modeled impact on p(red).`,
    });
  }
  if (input.epaDriftCount > 0) {
    steps.push({
      step: steps.length + 1,
      title: "Surface EPA drift",
      detail: `${input.epaDriftCount} event-vs-year EPA drift factor(s) from real cached metrics.`,
    });
  }
  if (input.factCount > 0) {
    steps.push({
      step: steps.length + 1,
      title: "Cite completed TBA matches",
      detail: `${input.factCount} FACT match result(s) cited; unscored matches are skipped.`,
    });
  }
  steps.push({
    step: steps.length + 1,
    title: "Optional metered AI deepen",
    detail:
      "When metered AI is enabled for this org, extra narrative reasoning can expand these steps — still without inventing DEMO stats.",
  });
  return steps;
}

/**
 * Win/loss match-outcome engine.
 * Engine id comes from org plan entitlements (Free/Access baseline → Pro → Max).
 * Grounded in TBA/Statbotics season signals + optional scout ops.
 * Labels MODEL vs FACT; cites completed matches when `matchResults` provided.
 */
export function predictMatch(input: MatchPredictionInput): MatchPrediction {
  const policy = strategyEnginePolicyForId(input.engineId ?? "weighted-current-v1");
  const engineInput = { ...input, engineId: policy.engineId };
  const breakdown = buildAllianceWinBreakdown(engineInput);
  const operations = new Map((input.operations ?? []).map((value) => [value.teamKey, value]));
  const red = input.red.map((team) =>
    rateTeam(team, input.currentYear, input.seasons, operations.get(team), policy, input.seasonScales),
  );
  const blue = input.blue.map((team) =>
    rateTeam(team, input.currentYear, input.seasons, operations.get(team), policy, input.seasonScales),
  );
  const sum = (values: typeof red, key: keyof (typeof red)[number]) =>
    values.reduce((total, value) => total + Number(value[key] ?? 0), 0);
  const margin = sum(red, "rating") - sum(blue, "rating");
  const eventBit = input.eventLabel ? ` at ${input.eventLabel}` : "";
  const citation = citeSources(input.seasons, [...input.red, ...input.blue]);
  const scoutSample = [...operations.values()].reduce((total, op) => total + (op.scoutSample ?? 0), 0);
  const allScoutEntryIds = [...operations.values()].flatMap((op) => op.scoutEntryIds ?? []);
  const foulEntryIds = [...operations.values()]
    .filter((op) => (op.foulRate ?? 0) >= 0.5)
    .flatMap((op) => op.scoutEntryIds ?? []);
  const capabilityEntryIds = [...operations.values()]
    .filter(
      (op) =>
        (op.autoCapability ?? 0) >= 0.35 ||
        (op.teleopCapability ?? 0) >= 0.35 ||
        (op.endgameCapability ?? 0) >= 0.35,
    )
    .flatMap((op) => op.scoutEntryIds ?? []);
  const autoCapTeams = [...operations.values()]
    .filter((op) => (op.autoCapability ?? 0) >= 0.45)
    .map((op) => op.teamKey);
  const teleopCapTeams = [...operations.values()]
    .filter((op) => (op.teleopCapability ?? 0) >= 0.45)
    .map((op) => op.teamKey);
  const qualityNotes = [...operations.values()].flatMap((op) => op.qualityNotes ?? []);
  const scoutProvenanceBit = allScoutEntryIds.length
    ? ` Scout entries: ${allScoutEntryIds
        .slice(0, 8)
        .map((id) => id.slice(0, 8))
        .join(", ")}.`
    : "";

  const seasonBit = policy.thisSeasonOnly
    ? "this-season signals only"
    : `up to ten seasons weighted 1.0 / 0.55 / 0.30 …${input.seasonScales?.length ? ", each on this season's scale" : ""}`;
  const factors: PredictionFactor[] = [
    {
      name: "weighted scoring",
      alliance: margin >= 0 ? "red" : "blue",
      impact: round(Math.abs(margin)),
      evidence: `MODEL ${policy.engineId}${eventBit}: ${seasonBit}. Alliance rating margin ${readable(margin)} from ${citation}.`,
      kind: "model",
    },
  ];
  const autoMargin = sum(red, "auto") - sum(blue, "auto");
  if (Math.abs(autoMargin) >= 1)
    factors.push({
      name: "autonomous",
      alliance: autoMargin > 0 ? "red" : "blue",
      impact: round(Math.abs(autoMargin)),
      evidence: `MODEL: Weighted autonomous EPA margin ${readable(autoMargin)} (${citation}).${
        autoCapTeams.length ? ` Scout auto-capable: ${autoCapTeams.join(", ")}.` : ""
      }`,
      kind: "model",
      scoutEntryIds: capabilityEntryIds.length ? capabilityEntryIds.slice(0, 12) : undefined,
    });
  const foulMargin = sum(red, "foulPenalty") - sum(blue, "foulPenalty");
  if (Math.abs(foulMargin) >= 0.25)
    factors.push({
      name: "foul exposure",
      alliance: foulMargin > 0 ? "blue" : "red",
      impact: round(Math.abs(foulMargin)),
      evidence: `MODEL: Org scout foul penalty (capped) margin ${readable(Math.abs(foulMargin))}; not a TBA fact.${scoutProvenanceBit}`,
      kind: "model",
      scoutEntryIds: foulEntryIds.length ? foulEntryIds : undefined,
    });
  if (scoutSample > 0)
    factors.push({
      name: "scout reliability",
      alliance: "neutral",
      impact: round(Math.min(5, scoutSample / 8)),
      evidence: `MODEL: ${Math.round(scoutSample)} org scout observations blended into ratings (max ${Math.round(policy.maxScoutBlend * 100)}% scout weight per team; quality-weighted).${scoutProvenanceBit}`,
      kind: "model",
      scoutEntryIds: allScoutEntryIds.length ? allScoutEntryIds.slice(0, 24) : undefined,
    });
  if (capabilityEntryIds.length || autoCapTeams.length || teleopCapTeams.length) {
    factors.push({
      name: "scout auto/teleop",
      alliance: "neutral",
      impact: round(Math.min(4, autoCapTeams.length + teleopCapTeams.length)),
      evidence: `MODEL: Scout-derived capabilities — auto ${autoCapTeams.join(", ") || "none"}; teleop ${teleopCapTeams.join(", ") || "none"}.${scoutProvenanceBit}`,
      kind: "model",
      scoutEntryIds: capabilityEntryIds.length ? capabilityEntryIds : undefined,
    });
  }

  if (policy.tier !== "baseline" && scoutSample > 0) {
    const avgQuality =
      [...operations.values()].reduce((total, op) => total + (op.qualityWeight ?? 1), 0) /
      Math.max(1, operations.size);
    factors.push({
      name: "TBA+scout trust blend",
      alliance: "neutral",
      impact: round(Math.min(6, policy.maxScoutBlend * 10 * avgQuality)),
      evidence: `MODEL ${policy.engineId}: TBA/Statbotics base with scout trust blend capped at ${Math.round(policy.maxScoutBlend * 100)}% (mean quality weight ${readable(avgQuality)}).${
        qualityNotes.length ? ` Quality notes: ${qualityNotes.slice(0, 3).join("; ")}.` : ""
      }`,
      kind: "model",
      scoutEntryIds: allScoutEntryIds.length ? allScoutEntryIds.slice(0, 16) : undefined,
    });
  }

  if (policy.thisSeasonOnly) {
    factors.push({
      name: "this-season rules",
      alliance: "neutral",
      impact: 1,
      evidence: `MODEL ${policy.engineId}: only ${input.currentYear} season signals contribute — prior-year EPA is excluded.`,
      kind: "model",
    });
  }

  for (const fact of breakdown.citations.slice(0, 4)) {
    factors.push({
      name: `match ${fact.matchKey}`,
      alliance: fact.winningAlliance ?? "neutral",
      impact: 1,
      evidence: fact.summary,
      kind: "fact",
    });
  }

  // Surface Max-only breakdown factors (EPA drift / full leave-one-out) in the prediction too.
  if (policy.tier === "max") {
    for (const factor of breakdown.keyFactors) {
      if (
        factor.name.startsWith("EPA drift") ||
        factor.name.includes("leave-one-out")
      ) {
        if (!factors.some((existing) => existing.name === factor.name)) {
          factors.push(factor);
        }
      }
    }
  }

  const reasoningSteps = policy.extraReasoningSteps
    ? buildReasoningSteps({
        engineId: policy.engineId,
        depth: policy.depth,
        thisSeasonOnly: policy.thisSeasonOnly,
        margin,
        scoutSample,
        citation,
        factCount: breakdown.citations.length,
        leaveOneOutCount: factors.filter((f) => f.name.includes("leave-one-out")).length,
        epaDriftCount: factors.filter((f) => f.name.startsWith("EPA drift")).length,
      })
    : undefined;

  return {
    matchKey: breakdown.matchKey,
    modelVersion: breakdown.modelVersion,
    pRed: breakdown.pRed,
    pBlue: breakdown.pBlue,
    confidenceLow: breakdown.confidenceLow,
    confidenceHigh: breakdown.confidenceHigh,
    effectiveSampleSize: breakdown.effectiveSampleSize,
    keyFactors: factors,
    caveats: [
      "MODEL output — not an official TBA result.",
      `Engine ${policy.engineId} · depth ${policy.depth} · ${policy.label}.`,
      ...(breakdown.effectiveSampleSize < 30
        ? ["Sparse historical/scouting sample; interval widened."]
        : []),
      scoutSample === 0
        ? "No org scout sample on this matchup; ratings use TBA/Statbotics event metrics only."
        : `Includes ${Math.round(scoutSample)} org scout observations as operational adjustments.`,
      breakdown.citations.length
        ? `${breakdown.citations.length} FACT TBA match result(s) cited for alliance context.`
        : "No completed TBA match results cited for these alliances yet.",
      ...(policy.thisSeasonOnly
        ? ["This-season rules only — prior-year EPA is not blended."]
        : []),
      "Prediction is decision support, not a guarantee.",
    ],
    citations: breakdown.citations,
    contributions: {
      red: breakdown.red,
      blue: breakdown.blue,
    },
    reasoningSteps,
  };
}

export function runWhatIf(
  prediction: MatchPrediction,
  changes: Array<{ alliance: Alliance; label: string; pointDelta: number }>,
) {
  const baselineMargin = Math.log(prediction.pRed / prediction.pBlue) * 12;
  const delta = changes.reduce(
    (total, change) => total + (change.alliance === "red" ? change.pointDelta : -change.pointDelta),
    0,
  );
  const pRed = clamp(1 / (1 + Math.exp(-(baselineMargin + delta) / 12)), 0.02, 0.98);
  return {
    baseline: prediction.pRed,
    pRed: round(pRed),
    pBlue: round(1 - pRed),
    delta: round(pRed - prediction.pRed),
    assumptions: changes.map(({ alliance, label, pointDelta }) => ({ alliance, label, pointDelta })),
  };
}

export function buildStrategyPlaybook(input: {
  prediction: MatchPrediction;
  ourAlliance: Alliance;
  opponentFoulRisk?: "low" | "medium" | "high" | "unknown";
}) {
  const winProbability =
    input.ourAlliance === "red" ? input.prediction.pRed : input.prediction.pBlue;
  const opponent = input.ourAlliance === "red" ? "blue" : "red";
  const favorable = input.prediction.keyFactors.filter((factor) => factor.alliance === input.ourAlliance);
  const adverse = input.prediction.keyFactors.filter((factor) => factor.alliance === opponent);
  const topContribution = (
    input.ourAlliance === "red"
      ? input.prediction.contributions?.red
      : input.prediction.contributions?.blue
  )
    ?.slice()
    .sort((a, b) => b.contributionPts - a.contributionPts)[0];

  return {
    title: `${input.prediction.matchKey} ${input.ourAlliance.toUpperCase()} playbook`,
    winProbability,
    priorities: [
      ...(adverse.some((factor) => factor.name === "autonomous")
        ? ["Use a conservative autonomous route that avoids interference and preserves a clean start."]
        : ["Execute the highest-tested autonomous routine; define the missed-auto fallback before queueing."]),
      winProbability < 0.45
        ? "Assign disruption only to a practiced defender while preserving one reliable scoring lane."
        : "Protect cycle consistency; do not trade reliable scoring for speculative defense.",
      input.opponentFoulRisk === "high"
        ? "Avoid baiting contact; preserve driver-station video and let referees call unsafe or protected-zone contact."
        : "Set explicit protected-zone and contact limits in the driver briefing.",
      ...(topContribution
        ? [
            `Protect ${topContribution.teamKey.replace(/^frc/i, "")}'s modeled contribution (${Math.round(topContribution.shareOfAlliance * 100)}% of alliance rating).`,
          ]
        : []),
    ],
    strengthsToProtect: favorable.map((factor) => factor.name),
    risksToMitigate: adverse.map((factor) => factor.name),
    checkpoints: ["after autonomous", "mid-match role check", "endgame transition"],
    debriefPrompts: [
      "Which prediction factor was wrong or missing?",
      "Did actual role execution match the plan?",
      "Record failures, fouls, and battery state before changing strategy.",
    ],
    provenance: input.prediction.keyFactors.map((factor) => factor.evidence),
  };
}

export function predictionAccuracy(
  outcomes: Array<{ pRed: number; winner: Alliance }>,
) {
  const decided = outcomes.filter(({pRed,winner}) =>
    Number.isFinite(pRed) && pRed >= 0 && pRed <= 1 && (winner === "red" || winner === "blue"));
  if (!decided.length) return { count: 0, picks: 0, accuracy: null, brierScore: null };
  const picks = decided.filter(({pRed}) => pRed !== 0.5);
  const correct = picks.filter(({ pRed, winner }) => (pRed > 0.5) === (winner === "red")).length;
  const brier =
    decided.reduce((sum, outcome) => sum + (outcome.pRed - (outcome.winner === "red" ? 1 : 0)) ** 2, 0) /
    decided.length;
  return { count: decided.length, picks: picks.length, accuracy: picks.length ? round(correct / picks.length) : null, brierScore: round(brier) };
}

/**
 * The pick list, built from your own scouting rather than only from season
 * ratings — see picklist-from-scouting.ts.
 */
export {
  MIN_MATCHES_FOR_PICKLIST,
  consistencyScore,
  metricRowFromProfile,
  pickListRowsFromScouting,
  reliabilityScore,
  scoutingPicklistWeights,
} from "./picklist-from-scouting";

export {
  formFieldLowerIsBetter,
  formMetricId,
  formMetricLabel,
  isFormMetricId,
  type BuiltinPicklistMetricId,
  type FormMetricId,
} from "./zscore-picklist";

export * from "./event-opr";
export * from "./seed-odds";

export {
  MAX_CATEGORY_DELTA_POINTS,
  MAX_CATEGORY_DELTA_SHARE,
  MAX_WIN_PROBABILITY_SHIFT,
  PREDICTION_AI_ENABLED,
  applyBoundedAdjustment,
} from "./prediction-adjustment";
export type { AdjustmentResult, CategoryDeltas } from "./prediction-adjustment";

export { additiveParts, scoringForSeason } from "./season-scoring";
export type { AdditiveParts, ScoringCategoryId, SeasonScoring } from "./season-scoring";

export {
  CATEGORY_NAMES,
  HOLDOUT_EVENT_KEYS,
  PRIOR_MEAN_SHRINK,
  SHIPPED_CATEGORY_MODEL,
  TUNING_EVENT_KEYS,
  CARD_SCORE_MODEL,
  chooseCategoryModel,
  forecastMatch,
  isBetterTuning,
  isMatchForecastSkip,
  metricsOf,
  phaseForEvent,
  replayHoldout,
  replaySplit,
  replayTuning,
} from "./walk-forward";
export type {
  AllianceRange,
  CalibrationBin,
  CategoryName,
  CategorySample,
  CategoryScores,
  CutMetrics,
  CutName,
  ForecastRow,
  MatchForecast,
  MatchForecastSkip,
  MetricsBundle,
  ModelCandidate,
  ModelKind,
  ModelSpec,
  ReplayMatch,
  ReplayOptions,
} from "./walk-forward";

export {
  CARD_HIGH_CONFIDENCE_AT,
  CARD_HIGH_CONFIDENCE_HITS,
  CARD_MARGIN_SHARE,
  CARD_RANGE_COVERAGE,
  CARD_RANGE_FITS,
  highConfidenceSentence,
} from "./range-display";
export type { FrozenRange } from "./range-display";

export {
  STUDY_EVENT_START,
  applyProbability,
  chooseProbability,
  confidenceTier,
  expectedAccuracy,
  fitRange,
  fitSplitConformal,
  measureRange,
  seasonPriorForEvent,
  normalWinProbability,
  rangeHalfWidth,
  rangeHeld,
  seasonPoints,
  seasonPriorsForStudy,
  walkForwardCalibrate,
  withNormalMargin,
  yearScales,
} from "./match-factors";
export type {
  ProbabilityChoice,
  ProbabilityRow,
  RangeCategory,
  RangeFit,
  RangeRow,
  StrengthEvent,
  StrengthRating,
  TeamSeasonPrior,
  YearScale,
} from "./match-factors";

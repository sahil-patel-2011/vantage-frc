/** Feedback is from public, pre-match, version-matched calls only. The DB supplies oldest first. */
export type FeedbackGame = {
  model: string;
  red: number;
  blue: number;
  pRed: number;
  actualRed: number;
  actualBlue: number;
  winner: string | null;
};
export type CompletedTrial = {
  model: string;
  events: number;
  matches: number;
  scoreGain: number;
  oddsGain: number;
  decided: number;
};
/** Promote only from independently recorded shadow calls at completed earlier events.
 * A replay or a better fit to this weekend is never enough to change the published odds. */
export function eligibleCorrections(trials: readonly CompletedTrial[], model: string) {
  const t = trials.find((x) => x.model === model);
  if (!t || t.events < 3 || t.matches < 60) return { scores: false, odds: false };
  return {
    scores: Number.isFinite(t.scoreGain) && t.scoreGain > 0,
    odds: t.decided >= 60 && Number.isFinite(t.oddsGain) && t.oddsGain > 0,
  };
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function fit(rows: FeedbackGame[]) {
  // Shrink the common scoring bias toward zero. Never learn a red-side preference.
  const bias =
    rows.reduce((s, r) => s + (r.actualRed + r.actualBlue - r.red - r.blue) / 2, 0) / (rows.length + 24);
  const mean = rows.reduce((s, r) => s + (r.red + r.blue) / 2, 0) / rows.length;
  const marginMiss =
    rows.reduce((s, r) => s + Math.abs(r.red - r.blue - (r.actualRed - r.actualBlue)), 0) / rows.length;
  return {
    bias: clamp(bias, -mean * 0.12, mean * 0.12),
    shrink: clamp((marginMiss / Math.max(mean, 1)) * 0.25, 0, 0.2),
  };
}
const pr = (p: number, w: number) => p + (0.5 - p) * w;
const mae = (r: FeedbackGame, bias: number) =>
  (Math.abs(r.actualRed - Math.max(0, r.red + bias)) + Math.abs(r.actualBlue - Math.max(0, r.blue + bias))) /
  2;
export function feedbackAdjustment(history: readonly FeedbackGame[], model: string) {
  const rows = history
    .filter(
      (r) =>
        r.model === model &&
        [r.red, r.blue, r.actualRed, r.actualBlue, r.pRed].every((v) => Number.isFinite(v) && v >= 0) &&
        r.pRed <= 1,
    )
    .slice(-80);
  if (rows.length < 36) return null;
  const train = rows.slice(0, -12),
    validation = rows.slice(-12),
    candidate = fit(train);
  const advantage = validation.reduce((n, r) => n + mae(r, 0) - mae(r, candidate.bias), 0);
  const decided = validation.filter((r) => r.winner === "red" || r.winner === "blue");
  const oddsGain = decided.reduce((n, r) => {
    const y = Number(r.winner === "red");
    return n + (r.pRed - y) ** 2 - (pr(r.pRed, candidate.shrink) - y) ** 2;
  }, 0);
  const bias = advantage > 0 ? candidate.bias : 0,
    shrink = decided.length >= 8 && oddsGain > 0 ? candidate.shrink : 0;
  return bias || shrink ? { bias, shrink, training: train.length, validation: validation.length } : null;
}

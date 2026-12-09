export type ScoreInterval = readonly [number, number];

export function scoreInterval(low: unknown, high: unknown): ScoreInterval | null {
  if (typeof low !== "number" || typeof high !== "number" || !Number.isFinite(low) || !Number.isFinite(high) ||
      low < 0 || high < low) return null;
  return [low, high];
}

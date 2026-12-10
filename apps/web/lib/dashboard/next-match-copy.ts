/**
 * Student-facing next-match score line and drivers.
 * Red/Blue are two alliance totals, never a dash "range".
 */

import { typicalScoreErrorCopy } from "@vantage/prediction-strategy";

const usable = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/**
 * Two alliance totals, each with the doubt that belongs to *this* match.
 *
 * It used to read "Red 94 · Blue 81 · typical error ±4 (last measured set)" —
 * one number describing how the model does on average, printed identically on
 * a match between robots with a season of history and one between robots
 * nobody has watched. The average is a fact about the model; a person reading
 * a card before a match is asking about the match.
 *
 * `redBand` / `blueBand` are preferred when the caller has them. The old line
 * is kept as the fallback rather than dropped, because a stored prediction
 * from before this change has only `errorBand`, and printing nothing would be
 * worse than printing what it knew.
 */
type ScoreEstimate = {
  redPredicted: number;
  bluePredicted: number;
  errorBand?: number | null;
  redBand?: number | null;
  blueBand?: number | null;
  redLow?: number | null;
  redHigh?: number | null;
  blueLow?: number | null;
  blueHigh?: number | null;
};

function scoreRange(low: number | null | undefined, high: number | null | undefined) {
  if (typeof low !== "number" || typeof high !== "number" || !Number.isFinite(low) || !Number.isFinite(high) || low < 0 || high < low) return null;
  return `${Math.round(low)} to ${Math.round(high)}`;
}

/** Separate the point estimates from their uncertainty for the two-column score sheet. */
export function nextMatchScoreSheet(input: ScoreEstimate) {
  const red = Math.round(input.redPredicted);
  const blue = Math.round(input.bluePredicted);
  const redRange = scoreRange(input.redLow, input.redHigh);
  const blueRange = scoreRange(input.blueLow, input.blueHigh);

  if (redRange !== null && blueRange !== null) {
    return { kind: "range", red, blue, redRange, blueRange, note: null } as const;
  }

  if (usable(input.redBand) && usable(input.blueBand)) {
    return { kind: "band", red, blue, redRange: `±${Math.round(input.redBand)}`, blueRange: `±${Math.round(input.blueBand)}`, note: null } as const;
  }

  return { kind: "total", red, blue, redRange: null, blueRange: null, note: usable(input.errorBand) ? typicalScoreErrorCopy(input.errorBand) : null } as const;
}

export function nextMatchScoreLine(input: ScoreEstimate): string {
  const score = nextMatchScoreSheet(input);
  if (score.kind === "range") return `Red ${score.redRange} · Blue ${score.blueRange}`;
  if (score.kind === "band") return `Red ${score.red} ${score.redRange} · Blue ${score.blue} ${score.blueRange}`;
  return `Red ${score.red} · Blue ${score.blue}${score.note ? ` · ${score.note}` : ""}`;
}

/**
 * Red / blue pieces under the total. Fouls stay off this line: they are noisy
 * and the total already includes the foul estimate.
 */
export function nextMatchCategoryLine(input: {
  redAuto: number | null;
  redTeleop: number | null;
  redEndgame: number | null;
  blueAuto: number | null;
  blueTeleop: number | null;
  blueEndgame: number | null;
  ranges?: {
    auto?: { redLow: number; redHigh: number; blueLow: number; blueHigh: number } | null;
    teleop?: { redLow: number; redHigh: number; blueLow: number; blueHigh: number } | null;
    endgame?: { redLow: number; redHigh: number; blueLow: number; blueHigh: number } | null;
    foul?: { redLow: number; redHigh: number; blueLow: number; blueHigh: number } | null;
  } | null;
}): string | null {
  const parts: string[] = [];
  const add = (
    label: string,
    red: number | null,
    blue: number | null,
    range?: { redLow: number; redHigh: number; blueLow: number; blueHigh: number } | null,
  ) => {
    if (range && [range.redLow, range.redHigh, range.blueLow, range.blueHigh].every((value) => Number.isFinite(value))) {
      parts.push(`${label} ${Math.round(range.redLow)} to ${Math.round(range.redHigh)} / ${Math.round(range.blueLow)} to ${Math.round(range.blueHigh)}`);
      return;
    }
    if (red == null || blue == null || !Number.isFinite(red) || !Number.isFinite(blue)) return;
    parts.push(`${label} ${Math.round(red)} / ${Math.round(blue)}`);
  };
  add("Auto", input.redAuto, input.blueAuto, input.ranges?.auto);
  add("Teleop", input.redTeleop, input.blueTeleop, input.ranges?.teleop);
  add("Endgame", input.redEndgame, input.blueEndgame, input.ranges?.endgame);
  if (input.ranges?.foul) add("Foul", null, null, input.ranges.foul);
  if (!parts.length) return null;
  return `Red / blue · ${parts.join(" · ")}`;
}

function asDriverList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((line): line is string => typeof line === "string" && line.trim().length > 0)
    .map((line) => line.trim())
    .slice(0, 3);
}

/** Prefer live score drivers; stored key-factor rows are a fallback. */
export function nextMatchDriverLines(data: Record<string, unknown>): string[] {
  const live = asDriverList(data.scoreDrivers);
  if (live.length) return live;
  if (!Array.isArray(data.keyFactors)) return [];
  const lines: string[] = [];
  for (const factor of data.keyFactors) {
    if (typeof factor === "string" && factor.trim()) {
      lines.push(factor.trim());
      continue;
    }
    if (!factor || typeof factor !== "object") continue;
    const record = factor as { name?: unknown; impact?: unknown };
    const name = typeof record.name === "string" ? record.name.trim() : "";
    const impact = typeof record.impact === "string" ? record.impact.trim() : "";
    const line = [name, impact].filter(Boolean).join(" — ");
    if (line) lines.push(line);
  }
  return lines.slice(0, 3);
}

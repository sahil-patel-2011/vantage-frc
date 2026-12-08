import type { CSSProperties } from "react";

/**
 * How full a slider's track is drawn (apple-controls.css). WebKit has no ::range-progress, so the
 * filled part of the track is a gradient that stops at this percentage.
 */
export function rangeFill(value: number, min: number, max: number): CSSProperties {
  const span = max - min;
  const share = span > 0 && Number.isFinite(value) ? Math.min(1, Math.max(0, (value - min) / span)) : 0;
  return { ["--range-fill" as string]: `${Math.round(share * 1000) / 10}%` };
}

import type { WallForecast } from "../use-match-board-intel";

export function ForecastTile({ forecast, side }: { forecast: WallForecast; side: "red" | "blue" | null }) {
  const win = side === "red" ? forecast.pRed : side === "blue" ? 1 - forecast.pRed : null;
  return <article className="kp wall-scores">
    <h2>Predicted score</h2>
    <dl><div><dt>Red</dt><dd>{forecast.red}</dd></div><div><dt>Blue</dt><dd>{forecast.blue}</dd></div></dl>
    <p>{win !== null ? `${Math.round(100 * win)}% chance our alliance wins · ${100-Math.round(100*win)}% opponent` : "Alliance estimate"}</p>
    <small>{forecast.observedMatches ? `${forecast.observedMatches} posted matches` : "Prior event ratings"}</small>
  </article>;
}

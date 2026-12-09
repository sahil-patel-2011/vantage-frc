export type GradedCall = {
  source: "team" | "reference";
  model: string;
  matchKey: string;
  red: number;
  blue: number;
  actualRed: number;
  actualBlue: number;
  pRed: number;
  winner: string | null;
  evidence: {
    explanation: string;
    posted: number | null;
    ai: { used: boolean; redDelta?: number; blueDelta?: number; model?: string; note?: string | null };
  };
};

export function scoreGrades(rows: GradedCall[]) {
  const groups = new Map<
    string,
    {
      model: string;
      source: GradedCall["source"];
      matches: number;
      exact: number;
      error: number;
      wins: number;
      decided: number;
      picks: number;
      brier: number;
    }
  >();
  const recent = [];
  for (const r of rows) {
    if (
      ![r.red, r.blue, r.actualRed, r.actualBlue].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      !Number.isFinite(r.pRed) ||
      r.pRed < 0 ||
      r.pRed > 1
    )
      continue;
    const key = `${r.source}:${r.model}`;
    const g = groups.get(key) ?? {
      source: r.source,
      model: r.model,
      matches: 0,
      exact: 0,
      error: 0,
      wins: 0,
      decided: 0,
      picks: 0,
      brier: 0,
    };
    const exact = r.red === r.actualRed && r.blue === r.actualBlue;
    const error = (Math.abs(r.red - r.actualRed) + Math.abs(r.blue - r.actualBlue)) / 2;
    const truth = r.winner === "red" ? 1 : r.winner === "blue" ? 0 : null;
    const correct = truth === null || r.pRed === 0.5 ? null : r.pRed > 0.5 === (truth === 1);
    g.matches++;
    g.exact += Number(exact);
    g.error += error;
    if (truth !== null) {
      g.brier += (r.pRed - truth) ** 2;
      g.decided++;
      if (correct !== null) {
        g.picks++;
        g.wins += Number(correct);
      }
    }
    groups.set(key, g);
    if (recent.length < 12) recent.push({ ...r, exact, correct, error });
  }
  return {
    models: [...groups.values()].map((g) => ({
      source: g.source,
      model: g.model,
      matches: g.matches,
      exact: g.exact,
      mae: g.error / g.matches,
      brier: g.decided ? g.brier / g.decided : null,
      accuracy: g.picks ? g.wins / g.picks : null,
    })),
    recent,
  };
}
export type ScoreReport = ReturnType<typeof scoreGrades>;

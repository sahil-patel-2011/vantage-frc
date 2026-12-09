export type MeasuredPrediction = { modelVersion: string; probability: number; winner: string; predictedAt: string; startedAt: string };
function beforeStart(call: string, start: string) {
  const a = Date.parse(call), b = Date.parse(start);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  // Postgres timestamps have microsecond precision, even when JS dates would tie.
  const fraction = (s: string) => (/\d{2}:\d{2}:\d{2}\.(\d+)/.exec(s)?.[1] ?? "").padEnd(6,"0").slice(0,6);
  return a < b || (a === b && fraction(call) < fraction(start));
}
/** Grades predictions made before the match began, never hindsight recomputations. */
export function evaluateRecordedPredictions(rows: MeasuredPrediction[]) {
  const groups = new Map<string, MeasuredPrediction[]>();
  for (const row of rows) {
    if (!["red", "blue"].includes(row.winner) || !Number.isFinite(row.probability) || row.probability < 0 || row.probability > 1 ||
      !beforeStart(row.predictedAt,row.startedAt)) continue;
    const group = groups.get(row.modelVersion) ?? []; group.push(row); groups.set(row.modelVersion, group);
  }
  return [...groups].map(([modelVersion, sample]) => {
    let correct=0, picks=0, loss=0, brier=0;
    for (const row of sample) {
      const truth = row.winner === "red" ? 1 : 0;
      const p = Math.max(1e-9, Math.min(1-1e-9, row.probability));
      if (row.probability !== .5) picks++;
      if ((row.probability > .5 && truth === 1) || (row.probability < .5 && truth === 0)) correct++;
      loss -= truth*Math.log(p)+(1-truth)*Math.log(1-p);
      brier += (row.probability-truth)**2;
    }
    return { modelVersion, matches: sample.length, picks, accuracy: picks ? correct/picks : null, logLoss: loss/sample.length, brier: brier/sample.length };
  }).sort((a,b) => b.matches-a.matches);
}

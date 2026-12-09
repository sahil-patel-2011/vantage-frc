/** Practice observations describe a task, not its value in any season's game. */
export type PlacementReport = {
  teamKey: string; matchKey: string; made: unknown; missed: unknown; confidence: string | null;
};
export type PlacementEvidence = {
  teamKey: string; pairedMatches: number; made: number; missed: number;
  conflictingMatches: number; incompleteMatches: number; unsureOnlyMatches: number;
};
const observed = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export function summarizePlacementEvidence(reports: readonly PlacementReport[]): PlacementEvidence[] {
  const teams = new Map<string, Map<string, PlacementReport[]>>();
  for (const r of reports) {
    if (!r.matchKey || !r.teamKey || (!observed(r.made) && !observed(r.missed))) continue;
    const matches = teams.get(r.teamKey) ?? new Map<string, PlacementReport[]>();
    const rows = matches.get(r.matchKey) ?? [];
    rows.push(r); matches.set(r.matchKey, rows); teams.set(r.teamKey, matches);
  }
  return [...teams].map(([teamKey, matches]) => {
    const result = { teamKey, pairedMatches: 0, made: 0, missed: 0, conflictingMatches: 0, incompleteMatches: 0, unsureOnlyMatches: 0 };
    for (const rows of matches.values()) {
      const usable = rows.filter(r => r.confidence !== "low");
      if (!usable.length) { result.unsureOnlyMatches++; continue; }
      const made = new Set(usable.map(r => r.made).filter(observed));
      const missed = new Set(usable.map(r => r.missed).filter(observed));
      if (made.size > 1 || missed.size > 1) { result.conflictingMatches++; continue; }
      const pair = usable.find(r => observed(r.made) && observed(r.missed));
      if (!pair || !observed(pair.made) || !observed(pair.missed)) { result.incompleteMatches++; continue; }
      result.made += pair.made; result.missed += pair.missed; result.pairedMatches++;
    }
    return result;
  }).sort((a, b) => b.pairedMatches - a.pairedMatches || a.teamKey.localeCompare(b.teamKey, "en", { numeric: true }));
}

export function placementEvidenceLabel(row: PlacementEvidence): string {
  const attempts = row.made + row.missed;
  const rate = attempts > 0 ? ` (${Math.round(row.made / attempts * 100)}%)` : "";
  const used = row.pairedMatches ? `${row.made} made in ${attempts} observed attempts${rate} across ${row.pairedMatches} ${row.pairedMatches === 1 ? "match" : "matches"}`
    : "No match with a usable pair of counts";
  return [used, row.conflictingMatches ? `${row.conflictingMatches} with conflicting counts` : "",
    row.incompleteMatches ? `${row.incompleteMatches} incomplete` : "", row.unsureOnlyMatches ? `${row.unsureOnlyMatches} marked unsure` : ""].filter(Boolean).join(" · ");
}

/** Briefing advice needs partner observations, not a public EPA or an assumed point value. */
export function placementBriefing(rows: readonly PlacementEvidence[], partners: readonly string[]): string | null {
  const placement = rows.filter(row => partners.includes(row.teamKey) && row.pairedMatches > 0 && row.made + row.missed > 0)
    .sort((a, b) => b.pairedMatches - a.pairedMatches || a.teamKey.localeCompare(b.teamKey))[0];
  if (!placement) return null;
  const number = placement.teamKey.replace(/^frc/i, "");
  const evidence = `${placement.made} of ${placement.made + placement.missed} observed placement attempts in ${placement.pairedMatches} ${placement.pairedMatches === 1 ? "match" : "matches"} succeeded.`;
  return placement.made
    ? `Ask ${number} which targets they can repeat before assigning a placement role: ${evidence}`
    : `Confirm a fallback with ${number} before relying on placement: ${evidence}`;
}

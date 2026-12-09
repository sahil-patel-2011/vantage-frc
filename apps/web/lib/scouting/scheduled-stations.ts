/** Current and older cached TBA alliance shapes. Keep empty positions: Red 3 must never shift into Red 2. */
export function scheduledStationKeys(alliance: unknown): string[] {
  const record = alliance && typeof alliance === "object" ? alliance as Record<string, unknown> : {};
  const keys = Array.isArray(alliance) ? alliance : Array.isArray(record.teamKeys) ? record.teamKeys : record.team_keys;
  return Array.isArray(keys) ? keys.slice(0, 3).map(team =>
    typeof team === "string" && /^frc[1-9]\d{0,4}[a-h]?$/.test(team.toLowerCase()) ? team : "") : [];
}

/** For membership or ratings only. The station picker needs the unfiltered slot positions. */
export function scheduledTeamKeys(alliance: unknown): string[] {
  return scheduledStationKeys(alliance).filter(Boolean).map(key => `frc${key.slice(3)}`);
}

/** Only a complete qualification lineup can rule out a typed robot. Playoffs allow substitutions. */
export function excludedByLineup(match: { matchKey: string; compLevel?: string | null; redAlliance?: unknown; blueAlliance?: unknown }, teamKey: string) {
  if ((match.compLevel ?? (/_qm\d+$/.test(match.matchKey) ? "qm" : "")) !== "qm") return false;
  const teams = new Set([...scheduledStationKeys(match.redAlliance), ...scheduledStationKeys(match.blueAlliance)]
    .filter(Boolean).map(team => team.toLowerCase()));
  return teams.size === 6 && !teams.has(teamKey.toLowerCase());
}

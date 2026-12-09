import { CARD_SCORE_MODEL, seasonPriorForEvent, type StrengthEvent, type StrengthRating, type TeamSeasonPrior } from "@vantage/prediction-strategy";
import strengthJson from "../../../../packages/prediction-strategy/test/fixtures/season-strength.json";

type StrengthFile = { events: StrengthEvent[]; ratings: StrengthRating[] };

const strengthFile = strengthJson as StrengthFile;
const archivedEvents = new Map(strengthFile.events.map(e => [e.key,e]));
const archivedRatings = new Map(strengthFile.ratings.map(r => [`${r.event}:${r.team}`,r]));
const byEvent = new Map<string, Map<string,TeamSeasonPrior>>();

/**
 * Priors whose event ended before `start`. Null when the date is missing.
 * The ratings file is imported here so the server bundle carries it. It is
 * not re-exported from the prediction package, which the browser also imports.
 */
export function priorForEvent(eventKey: string, start: string | null): Map<string, TeamSeasonPrior> | null {
  if (!start) return null;
  const key = `${eventKey}:${start}`;
  const cached = byEvent.get(key);
  if (cached) return cached;
  const prior = seasonPriorForEvent({
    events: strengthFile.events,
    ratings: strengthFile.ratings,
    eventKey,
    start,
    seasonDecay: CARD_SCORE_MODEL.seasonDecay ?? 0.45,
  });
  if (!prior.size) return null;
  if (byEvent.size >= 16) byEvent.delete(byEvent.keys().next().value!);
  byEvent.set(key, prior);
  return prior;
}

/** Refresh same-game points by event/team, not by stacking two copies of the
 * same result. Keep the validated historical model if the live feed adds no news. */
export function updateSeasonPriors(input: { season:number; eventKey:string; startDate:string|null;
  priors: readonly { event:string; team:string; matches:number; opr:number }[] }) {
  const archive = input.season === 2026 ? priorForEvent(input.eventKey,input.startDate) : null;
  const changed = new Map<string,TeamSeasonPrior>();
  const seen = new Set<string>();
  for (const r of input.priors) {
    const team = r.team.toLowerCase(), id = `${r.event}:${team}`;
    if (r.event === input.eventKey || !r.event.startsWith(String(input.season)) || seen.has(id) ||
      !Number.isFinite(r.opr) || !Number.isSafeInteger(r.matches) || r.matches <= 0) continue;
    seen.add(id);
    const event = archive ? archivedEvents.get(r.event) : undefined;
    const old = event && event.year===input.season && input.startDate && event.end<input.startDate ? archivedRatings.get(id) : undefined;
    if (old?.matches === r.matches && old.opr === r.opr) continue;
    const prior = changed.get(team) ?? archive?.get(team) ?? {sameWeight:0,samePoints:0,zWeight:0,z:0,playoffWeight:0,playoffDelta:0};
    const oldWeight = old && old.matches>0 && Number.isFinite(old.opr) ? old.matches : 0;
    const weight = prior.sameWeight - oldWeight + r.matches;
    changed.set(team,{...prior,sameWeight:weight,samePoints:(prior.samePoints*prior.sameWeight-(oldWeight ? old!.opr*oldWeight : 0)+r.opr*r.matches)/weight});
  }
  if (archive && !changed.size) return undefined; // exactly the previously validated card
  return new Map([...(archive ?? []), ...changed]);
}

export function eventStartIso(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  if (typeof value === "string") return /^(\d{4}-\d{2}-\d{2})/.exec(value)?.[1] ?? null;
  if (Number.isNaN(value.getTime())) return null;
  return value.toISOString().slice(0, 10);
}

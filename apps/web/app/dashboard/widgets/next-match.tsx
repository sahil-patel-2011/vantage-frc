"use client";

import { ourSideRange } from "../../../lib/strategy/our-side-range";
import { nextMatchScoreSheet } from "../../../lib/dashboard/next-match-copy";
import { PredictionFollowup } from "./prediction-followup";
import { numericOrNull } from "../../../lib/strategy/numeric-or-null";
import { predictionWinDisplay } from "../../../lib/strategy/prediction-display";
import { matchShortLabel } from "../../../lib/matches/no-next-match";
import { countdownLabel, MatchClock } from "./live-countdown";
import { PredictMatchButton } from "./predict-match";
import { scheduledTeamKeys } from "../../../lib/scouting/scheduled-stations";
import { MatchLineups } from "../../../components/match-lineups";

function allianceTeams(alliance: unknown) {
  return scheduledTeamKeys(alliance).map(key => key.slice(3)).join(" · ") || "—";
}

function matchLabel(level: unknown, matchNumber: unknown) {
  const number = numericOrNull(matchNumber);
  if (number === null || !Number.isInteger(number) || number < 1) return null;
  return typeof level === "string" && level ? matchShortLabel(level.toLowerCase(), number) : `Match ${number}`;
}

export function NextMatchLive({ data, orgId }: { data: Record<string, unknown>; orgId?: string }) {
  const scheduled = data.scheduledTime as string | undefined;
  const alliance = data.ourAlliance === "red" || data.ourAlliance === "blue" ? data.ourAlliance : null;
  const evidence = {
    modelVersion: typeof data.modelVersion === "string" ? data.modelVersion : null,
    source: typeof data.source === "string" ? data.source : null,
    grounded: typeof data.grounded === "boolean" ? data.grounded : null,
    status: typeof data.status === "string" ? data.status : null,
    caveats: Array.isArray(data.caveats) ? data.caveats.filter((c): c is string => typeof c === "string") : [],
  };
  const win = predictionWinDisplay({
    // numericOrNull, not Number(): a null probability coerces to 0, and the
    // widget then told the drive team "0% chance we win" for a match nobody
    // had predicted yet.
    pRed: numericOrNull(data.pRed),
    pBlue: numericOrNull(data.pBlue),
    alliance,
    ...evidence,
  });
  // Stored intervals are about red winning; show ours so the range brackets our win %.
  const range = ourSideRange(numericOrNull(data.confidenceLow), numericOrNull(data.confidenceHigh), alliance);
  const low = range?.low ?? null;
  const high = range?.high ?? null;

  const label = matchLabel(data.compLevel, data.matchNumber) ?? "Match";
  const partners = Array.isArray(data.partners) ? data.partners.map(String) : null;
  const opponents = Array.isArray(data.opponents) ? data.opponents.map(String) : null;
  // Match the reading order of the lineup directly below: our alliance, then theirs.
  const scoreOrder = alliance === "blue" ? ["blue", "red"] as const : ["red", "blue"] as const;
  const red = numericOrNull(data.redPredicted), blue = numericOrNull(data.bluePredicted);
  // The snapshot computes points from event data separately from stored win odds.
  // A stale or demo odds model must not hide a real pair of point estimates.
  const score = red !== null && red >= 0 && blue !== null && blue >= 0 ? nextMatchScoreSheet({
    redPredicted: red, bluePredicted: blue, errorBand: numericOrNull(data.errorBand),
    redBand: numericOrNull(data.redBand), blueBand: numericOrNull(data.blueBand),
    redLow: numericOrNull(data.redLow), redHigh: numericOrNull(data.redHigh),
    blueLow: numericOrNull(data.blueLow), blueHigh: numericOrNull(data.blueHigh),
  }) : null;

  return (
    <div className={`dash-next-match nm${alliance ? ` alliance-${alliance}` : ""}`}>
      <div className="nm-top">
        <div className="nm-title">
          {/* "Qual 31", the name people say, not "QM" over "31". */}
          <strong className="nm-match">{label}</strong>
          {alliance ? (
            <span className={`nm-alliance nm-alliance-${alliance}`}>
              {typeof data.bumperCue === "string" && data.bumperCue
                ? data.bumperCue
                : `${alliance === "red" ? "Red" : "Blue"} alliance`}
            </span>
          ) : null}
        </div>
        <MatchClock iso={scheduled} className="dash-countdown nm-clock" />
      </div>
      {!alliance && typeof data.bumperCue === "string" && data.bumperCue ? (
        <p className="dash-bumper-cue nm-bumpers">{data.bumperCue}</p>
      ) : null}
      {score && <div className="nm-projection" role="group" aria-label="Projected score">
        <p>Projected score</p>
        <dl>{scoreOrder.map(side => {
          const interval = side === "red" ? score.redRange : score.blueRange;
          return <div key={side} data-alliance={side}>
            <dt>{side === "red" ? "Red" : "Blue"}</dt>
            <dd>{score[side]}{interval && <> <small>Range {interval}</small></>}</dd>
          </div>;
        })}</dl>
        {score.note && <small>{score.note}</small>}
      </div>}
      {partners || opponents ? <MatchLineups partners={partners ?? []} opponents={opponents ?? []} /> : null}
      {win ? (
        <div className="nm-win" role="group" aria-label={`${win.label} chance we win`}>
          <div className="nm-win-head">
            <strong>{win.label}</strong>
            <span>
              chance we win
              {low != null && high != null
                ? // No-break around the dash: "64–" and "85%" landed on two lines.
                  ` · usually ${Math.round(low * 100)}\u2060–\u2060${Math.round(high * 100)}%`
                : ""}
            </span>
          </div>
          <div className="nm-bar" aria-hidden="true">
            <i style={{ width: `${win.percent}%` }} />
          </div>
        </div>
      ) : (
        <p className="app-muted">No win chance for this match yet.</p>
      )}
      {typeof data.categoryLine === "string" && data.categoryLine.trim() ? (
        <p className="app-muted">{data.categoryLine.trim()}</p>
      ) : null}
      <PredictionFollowup
        enabled={data.predictionAi === true}
        orgId={orgId}
        matchKey={typeof data.matchKey === "string" ? data.matchKey : undefined}
      />
      {/* Where the doubt is coming from, in one sentence — usually a named
          robot that has been breaking down, which is the thing a drive team
          can actually do something about before the match starts. */}
      {typeof data.confidence === "string" && data.confidence.trim() ? (
        <p className="app-muted dash-next-confidence">{data.confidence.trim()}</p>
      ) : null}
      {typeof data.briefing === "string" && data.briefing ? (
        <p className="dash-bumper-cue">{data.briefing}</p>
      ) : null}
      {/* No factor rows: "weighted scoring", "autonomous", "foul exposure" are the model's
          words, bare here. The briefing this card links to explains the match. */}
      {/* Keyed by match: when the card moves on to the next match, the button starts fresh and a
          result still on its way for the old match is dropped (that instance unmounts). */}
      {orgId && typeof data.matchKey === "string" ? (
        <PredictMatchButton key={data.matchKey} orgId={orgId} matchKey={data.matchKey} planHref={typeof data.href === "string" ? data.href : null} />
      ) : null}
      <NextMatchFooter data={data} orgId={orgId} />
      {/* The alliances only when "With … vs …" above could not say them. */}
      {Array.isArray(data.partners) || Array.isArray(data.opponents) ? null : (
        <footer>
          <div>
            <span>Red</span> <b>{allianceTeams(data.redAlliance)}</b>
          </div>
          <div>
            <span>Blue</span> <b>{allianceTeams(data.blueAlliance)}</b>
          </div>
        </footer>
      )}
    </div>
  );
}

/** Checklist, and which match comes after this one ("After · Qual 52 · 1 hr 51 min"). */
function NextMatchFooter({ data, orgId }: { data: Record<string, unknown>; orgId?: string }) {
  const checklist = typeof data.checklistHref === "string" ? data.checklistHref : null;
  // Any other match, two playoff alliances, or any six robots (the Predict page).
  const predictHref = orgId ? `/match-sim?orgId=${encodeURIComponent(orgId)}` : null;
  const after = data.after && typeof data.after === "object" ? (data.after as { compLevel?: unknown; matchNumber?: unknown; scheduledTime?: unknown }) : null;
  const afterLabel = after ? matchLabel(after.compLevel, after.matchNumber) : null;
  const afterTime = after && typeof after.scheduledTime === "string" ? after.scheduledTime : null;
  if (!checklist && !afterLabel && !predictHref) return null;
  return (
    <div className="nm-footer">
      {checklist ? <a href={checklist}>Checklist</a> : null}
      {predictHref ? <a href={predictHref}>Predict other matches</a> : null}
      {afterLabel ? (
        <span suppressHydrationWarning>
          After · {afterLabel}
          {afterTime && new Date(afterTime).getTime() > Date.now() ? ` · ${countdownLabel(afterTime)}` : ""}
        </span>
      ) : null}
    </div>
  );
}

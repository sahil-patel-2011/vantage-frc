import { createHash } from "node:crypto";
import type { PoolClient } from "@neondatabase/serverless";
import { withSavepoint } from "@vantage/db";
import type { MatchForecast } from "@vantage/prediction-strategy";
import { scheduledTeamKeys } from "../scouting/scheduled-stations";
import { scoreFromFeed, type MatchScoreInputs } from "./match-score-feed";
import { scoreInterval } from "./score-interval";

/** Deliberately excludes raw scouting notes, user identifiers and prompt contents. */
export function scoreCall(
  feed: MatchScoreInputs,
  base: MatchForecast & {
    observedMatches?: number;
    baseline?: { red: number; blue: number; pRed: number };
    calibration?: unknown;
  },
  ai?: { forecast: MatchForecast; model?: string; provider?: string; note: string | null },
) {
  const score = ai?.forecast ?? base;
  const evidence = {
    version: 1,
    redTeams: scheduledTeamKeys(feed.red),
    blueTeams: scheduledTeamKeys(feed.blue),
    posted: base.observedMatches ?? null,
    priorEvents: [...new Set(feed.priors.map((r) => r.event))].sort(),
    explanation: base.confidence,
    redParts: base.red,
    blueParts: base.blue,
    // An AI-adjusted point estimate does not inherit the statistical model's measured bounds.
    intervals: ai ? null : {red:scoreInterval(base.redLow,base.redHigh),blue:scoreInterval(base.blueLow,base.blueHigh)},
    baseline: base.baseline ?? { red: base.red.total, blue: base.blue.total, pRed: base.redWinProbability },
    calibration: base.calibration ?? null,
    ai: ai
      ? {
          used: true,
          provider: ai.provider ?? null,
          model: ai.model ?? null,
          note: ai.note?.slice(0, 280) || null,
          redDelta: score.red.total - base.red.total,
          blueDelta: score.blue.total - base.blue.total,
          probabilityDelta: score.redWinProbability - base.redWinProbability,
        }
      : { used: false },
  };
  const values = {
    matchKey: feed.matchKey,
    model: `${score.modelId}@1${ai ? "+ai" : ""}`,
    red: Math.round(score.red.total),
    blue: Math.round(score.blue.total),
    pRed: score.redWinProbability,
    evidence,
  };
  return { ...values, signature: createHash("sha256").update(JSON.stringify(values)).digest("hex") };
}
export function referenceCall(feed: MatchScoreInputs) {
  const score = scoreFromFeed(feed);
  return score ? scoreCall(feed, score) : null;
}
export async function keepTeamCall(client: PoolClient, orgId: string, call: ReturnType<typeof scoreCall>) {
  return withSavepoint(
    client,
    async () => {
      const r = await client.query(
        `INSERT INTO team_score_calls(org_id,match_key,model,red,blue,p_red,evidence,signature)
       SELECT $1::uuid,m.match_key,$3::text,$4::int,$5::int,$6::float8,$7::jsonb,$8::text FROM matches_ref m
       WHERE m.match_key=$2::text AND m.actual_time IS NULL AND m.post_result_time IS NULL AND m.winning_alliance IS NULL
         AND coalesce((m.red_alliance->>'score')::int,-1)<0 AND coalesce((m.blue_alliance->>'score')::int,-1)<0
         AND has_org_role($1::uuid,ARRAY['owner','admin','scout']::org_role[])
       ON CONFLICT DO NOTHING`,
        [
          orgId,
          call.matchKey,
          call.model,
          call.red,
          call.blue,
          call.pRed,
          JSON.stringify(call.evidence),
          call.signature,
        ],
      );
      return Boolean(r.rowCount);
    },
    false,
  );
}

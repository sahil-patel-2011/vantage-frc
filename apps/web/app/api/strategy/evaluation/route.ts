import { withScoutingRequest, scoutingErrorResponse } from "../../../../lib/scouting-auth";
import { evaluateRecordedPredictions, type MeasuredPrediction } from "../../../../lib/strategy/prediction-evaluation";
import { scoreGrades, type GradedCall } from "../../../../lib/strategy/score-grades";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const orgId = new URL(request.url).searchParams.get("orgId");
    const result = await withScoutingRequest(orgId, async client => {
      const rows = await client.query<MeasuredPrediction>(
        `SELECT p.model_version AS "modelVersion", p.p_red AS probability, m.winning_alliance AS winner,
          p.scored_at AS "predictedAt", m.actual_time AS "startedAt"
         FROM predictions p JOIN matches_ref m ON m.match_key=p.match_key
         WHERE p.org_id=$1 AND m.actual_time IS NOT NULL AND p.scored_at<m.actual_time
           AND m.winning_alliance IN ('red','blue') ORDER BY m.actual_time DESC LIMIT 2000`, [orgId],
      );
      const rowsWithDates = rows.rows.map(row => ({ ...row, predictedAt: String(row.predictedAt), startedAt: String(row.startedAt) }));
      const grades = await client.query<GradedCall>(`SELECT source,model,match_key AS "matchKey",red,blue,actual_red AS "actualRed",
          actual_blue AS "actualBlue",p_red AS "pRed",winner,evidence FROM (
          (SELECT 'team' AS source,model,match_key,red,blue,actual_red,actual_blue,p_red,winner,evidence,actual_time
           FROM graded_team_score_calls WHERE org_id=$1::uuid ORDER BY actual_time DESC LIMIT 500)
          UNION ALL
          (SELECT 'reference' AS source,model,match_key,red,blue,actual_red,actual_blue,p_red,winner,evidence,actual_time
           FROM graded_reference_score_calls ORDER BY actual_time DESC LIMIT 500)
        ) calls ORDER BY actual_time DESC,source DESC,match_key`,[orgId]);
      return { models: evaluateRecordedPredictions(rowsWithDates), scores:scoreGrades(grades.rows) };
    });
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return scoutingErrorResponse(error); }
}

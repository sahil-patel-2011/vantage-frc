import { withScoutingRequest, scoutingErrorResponse } from "../../../../lib/scouting-auth";
import { evaluateRecordedPredictions } from "../../../../lib/strategy/prediction-evaluation";
import { readRecordedOutcomes } from "../../../../lib/strategy/recorded-outcomes";
import { scoreGrades, type GradedCall } from "../../../../lib/strategy/score-grades";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const orgId = new URL(request.url).searchParams.get("orgId");
    const result = await withScoutingRequest(orgId, async client => {
      const outcomes = await readRecordedOutcomes(client, orgId!, {perModel:true, limit:2000});
      const grades = await client.query<GradedCall>(`SELECT source,model,match_key AS "matchKey",red,blue,actual_red AS "actualRed",
          actual_blue AS "actualBlue",p_red AS "pRed",winner,evidence FROM (
          (SELECT 'team' AS source,model,match_key,red,blue,actual_red,actual_blue,p_red,winner,evidence,actual_time
           FROM graded_team_score_calls WHERE org_id=$1::uuid ORDER BY actual_time DESC LIMIT 500)
          UNION ALL
          (SELECT 'reference' AS source,model,match_key,red,blue,actual_red,actual_blue,p_red,winner,evidence,actual_time
           FROM graded_reference_score_calls ORDER BY actual_time DESC LIMIT 500)
        ) calls ORDER BY actual_time DESC,source DESC,match_key`,[orgId]);
      return { models: evaluateRecordedPredictions(outcomes.map(row => ({...row,probability:row.pRed}))), scores:scoreGrades(grades.rows) };
    });
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return scoutingErrorResponse(error); }
}

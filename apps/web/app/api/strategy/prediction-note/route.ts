import { auth } from "@vantage/core";
import { withRls } from "@vantage/db";
import { readScoreInputs, scoreFromFeed } from "../../../../lib/strategy/match-score-feed";
import { scoreCall, keepTeamCall } from "../../../../lib/strategy/score-history";
import { headers } from "next/headers";
import { maybeAdjustMatchForecast, predictionAiRequested } from "../../../../lib/strategy/prediction-ai";

const off = () => Response.json({ enabled: false, measured: false, aiUsed: false, note: null });

/**
 * Background step for a match the page has already predicted.
 * While the switch is off this returns immediately and does not open a model call.
 * When it is on, the model is the org's configured chat adapter (any provider).
 */
export async function POST(request: Request) {
  if (!predictionAiRequested()) return off();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Your session ended. Sign in again." }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const orgId = typeof body.orgId === "string" ? body.orgId : "";
  const matchKey = typeof body.matchKey === "string" ? body.matchKey : "";
  const notes = typeof body.notes === "string" ? body.notes : "";
  if (!orgId || !matchKey) return Response.json({ error: "Missing match" }, { status: 400 });

  try {
    const result = await withRls({ userId: session.user.id, orgId }, async (client) => {
      const feed = await readScoreInputs(client, matchKey);
      const forecast = scoreFromFeed(feed);
      if (!feed || !forecast) return { enabled: true, measured: false, aiUsed: false, note: null };
      const adjusted = await maybeAdjustMatchForecast({
        client,
        orgId,
        userId: session.user.id,
        forecast,
        notes,
      });
      await keepTeamCall(client,orgId,scoreCall(feed,forecast));
      if (adjusted.aiUsed) await keepTeamCall(client,orgId,scoreCall(feed,forecast,adjusted));
      return {
        enabled: true,
        measured: false,
        aiUsed: adjusted.aiUsed,
        note: adjusted.note,
        red: adjusted.forecast.red.total,
        blue: adjusted.forecast.blue.total,
        redWinProbability: adjusted.forecast.redWinProbability,
      };
    });
    return Response.json(result);
  } catch {
    return Response.json({ enabled: true, measured: false, aiUsed: false, note: null });
  }
}

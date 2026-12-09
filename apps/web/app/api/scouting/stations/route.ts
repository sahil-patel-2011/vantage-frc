import { z } from "zod";
import { assertNotViewOnly } from "@vantage/db";
import { isViewOnlyRefusal, VIEW_ONLY_MESSAGE } from "@vantage/db/view-only";
import { withScoutingRequest, ScoutingHttpError } from "../../../../lib/scouting-auth";
import { validStationTarget } from "../../../../lib/scouting/station-coverage";
import { coverageEventKey } from "../../../../lib/scouting/coverage-request";
import { openStation, readStationCoverage, releaseStation } from "../../../../lib/scouting/station-presence";
import { parseSecureJson, RequestSecurityError } from "../../../../lib/security/request";

const scope = z.object({ orgId: z.string().uuid(), eventKey: coverageEventKey }).strict();
const command = scope.extend({
  action: z.enum(["open", "release"]), matchKey: z.string().max(160), teamKey: z.string().max(16),
  leaseId: z.string().uuid(), previousLeaseId: z.string().uuid().optional(), duplicate: z.boolean().optional(), clientId: z.string().min(1).max(160).optional(),
}).refine(row => validStationTarget(row.eventKey, row.matchKey, row.teamKey));

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
}
function failure(error: unknown) {
  if (error instanceof RequestSecurityError || error instanceof ScoutingHttpError) return json({ error: error.message }, error.status);
  if (isViewOnlyRefusal(error)) return json({ error: VIEW_ONLY_MESSAGE }, 403);
  return json({ error: "Could not check which robots are covered." }, 503);
}
export async function GET(request: Request) {
  try {
    const parsed = scope.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return json({ error: "Choose a team and event." }, 400);
    return json(await withScoutingRequest(parsed.data.orgId, client => readStationCoverage(client, parsed.data)));
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    const body = await parseSecureJson(request, command);
    return json(await withScoutingRequest(body.orgId, async client => {
      if (body.action === "release") {
        await releaseStation(client, body);
        return { status: "released" };
      }
      await assertNotViewOnly(client, body.orgId);
      return openStation(client, { ...body, duplicate: body.duplicate === true });
    }));
  } catch (error) { return failure(error); }
}

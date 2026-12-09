import {
  intelErrorResponse,
  IntelHttpError,
  withIntelRequest,
} from "../../../../lib/intel/auth";
import { requestOrigin } from "../../../../lib/products/products";
import { audienceInput, scoutAudience } from "../../../../lib/scouting/audience";
const isUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function response(body: unknown) {
  return Response.json(body, {
    headers: { "cache-control": "private, no-store" },
  });
}

export async function GET(request: Request) {
  try {
    const orgId = new URL(request.url).searchParams.get("orgId");
    if (!orgId || !isUuid(orgId))
      throw new IntelHttpError(400, "Choose a valid team.");
    return response(
      await withIntelRequest(orgId, client => scoutAudience(client, orgId)),
    );
  } catch (error) {
    return intelErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    if (request.headers.get("origin") !== requestOrigin(request))
      throw new IntelHttpError(403, "Open Vantage to change this setting.");
    const body = await request.json().catch(() => null);
    const change = body && audienceInput(body);
    if (!body || !isUuid(body.orgId) || !change)
      throw new IntelHttpError(400, "A team and sharing choice are required.");
    return response(
      await withIntelRequest(body.orgId, async (client) => {
        const permission = await client.query<{ allowed: boolean }>(
          "SELECT NOT is_org_viewer($1::uuid) AND has_org_capability($1, 'manage_scouting'::org_capability) AS allowed",
          [body.orgId],
        );
        if (!permission.rows[0]?.allowed)
          throw new IntelHttpError(
            403,
            "Scouting lead access is required to change scouting sharing.",
          );
        return scoutAudience(client, body.orgId, change);
      }),
    );
  } catch (error) {
    return intelErrorResponse(error);
  }
}

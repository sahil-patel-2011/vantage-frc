import {
  AdminRouteError,
  NO_STORE,
  UUID_PATTERN,
  adminErrorResponse,
  asPlatformAdmin,
  readJsonBody,
} from "../../../../lib/admin/admin-route";
import { audienceInput, scoutAudience } from "../../../../lib/scouting/audience";

export async function GET(request: Request) {
  try {
    const orgId = new URL(request.url).searchParams.get("orgId") ?? "";
    return Response.json(
      await asPlatformAdmin((client) => {
        if (!UUID_PATTERN.test(orgId)) throw new AdminRouteError(400, "Choose a team.");
        return scoutAudience(client, orgId);
      }),
      { headers: NO_STORE },
    );
  } catch (error) {
    return adminErrorResponse(error, "Could not read the scouting audience.");
  }
}
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    return Response.json(
      await asPlatformAdmin(
        (client) => {
          const change = audienceInput(body);
          if (typeof body.orgId !== "string" || !UUID_PATTERN.test(body.orgId) || !change)
            throw new AdminRouteError(400, "Choose a team and audience.");
          return scoutAudience(client, body.orgId, change);
        },
        { fresh: true },
      ),
      { headers: NO_STORE },
    );
  } catch (error) {
    return adminErrorResponse(error, "Could not save this scouting audience.");
  }
}

import { DAY_RE, apiError, gatewayResponse, withAccess } from "@/server/api";
import { gateway } from "@/server/gateway";

/** C12 #3: one UTC day of usage (default today). */
export async function GET(request: Request, ctx: RouteContext<"/api/projects/[id]/usage">) {
  const { id } = await ctx.params;
  return withAccess({ projectId: id, role: "member" }, async ({ project }) => {
    const day = new URL(request.url).searchParams.get("day") ?? undefined;
    if (day !== undefined && (!DAY_RE.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`)))) {
      return apiError(400, "bad_request", "day must be YYYY-MM-DD.");
    }
    return gatewayResponse(await gateway().usage(project!.id, day));
  });
}

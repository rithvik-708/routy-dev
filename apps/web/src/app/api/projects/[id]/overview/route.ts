import { overviewWindowSchema } from "@routy/shared";
import { UUID_RE, apiError, environmentInProject, gatewayResponse, withAccess } from "@/server/api";
import { gateway } from "@/server/gateway";

/** C12 #4: totals, series and breakdowns for a window, optionally one environment. */
export async function GET(request: Request, ctx: RouteContext<"/api/projects/[id]/overview">) {
  const { id } = await ctx.params;
  return withAccess({ projectId: id, role: "member" }, async ({ project }) => {
    const q = new URL(request.url).searchParams;
    const window = overviewWindowSchema.safeParse(q.get("window") ?? "7d");
    if (!window.success) return apiError(400, "bad_request", "window must be 24h, 7d or 30d.");
    const environmentId = q.get("environment_id") ?? undefined;
    if (environmentId !== undefined && (!UUID_RE.test(environmentId) || !(await environmentInProject(project!.id, environmentId)))) {
      return apiError(404, "not_found", "Unknown environment.");
    }
    return gatewayResponse(await gateway().overview(project!.id, { window: window.data, environmentId }));
  });
}

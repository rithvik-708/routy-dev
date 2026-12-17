import { gatewayResponse, withAccess } from "@/server/api";
import { gateway } from "@/server/gateway";

/** C12 #6: last use and today's requests per key. */
export async function GET(_request: Request, ctx: RouteContext<"/api/projects/[id]/keys-usage">) {
  const { id } = await ctx.params;
  return withAccess({ projectId: id, role: "member" }, async ({ project }) =>
    gatewayResponse(await gateway().keysUsage(project!.id)),
  );
}

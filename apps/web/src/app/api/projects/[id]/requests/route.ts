import { z } from "zod";
import { UUID_RE, apiError, environmentInProject, gatewayResponse, withAccess } from "@/server/api";
import { gateway } from "@/server/gateway";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  cursor: z.string().regex(/^[\x21-\x7e]{1,512}$/).optional(),
  environment_id: z.string().regex(UUID_RE).optional(),
  model: z.string().min(1).max(200).optional(),
  status: z.enum(["success", "error"]).optional(),
  tag: z.string().min(1).max(64).optional(),
});

/** C12 #5: request metadata, newest first, with an opaque cursor. */
export async function GET(request: Request, ctx: RouteContext<"/api/projects/[id]/requests">) {
  const { id } = await ctx.params;
  return withAccess({ projectId: id, role: "member" }, async ({ project }) => {
    const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path.join(".") ?? "query";
      return apiError(400, "bad_request", `Invalid ${field}.`);
    }
    const q = parsed.data;
    if (q.environment_id && !(await environmentInProject(project!.id, q.environment_id))) {
      return apiError(404, "not_found", "Unknown environment.");
    }
    return gatewayResponse(
      await gateway().requests(project!.id, {
        limit: q.limit,
        cursor: q.cursor,
        environmentId: q.environment_id,
        model: q.model,
        status: q.status,
        tag: q.tag,
      }),
    );
  });
}

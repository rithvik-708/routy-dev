import { isEnvironmentName } from "@routy/shared";
import { getDb } from "@/db/client";
import { cliError, cliJson, withCli } from "@/server/cli-api";
import { gateway } from "@/server/gateway";
import { projectEnvironments } from "@/server/projects-service";

/** GET /api/cli/projects/{id}/status?environment= → {environment:{name,mode}, usage: C12 #3 | null}. */
export async function GET(request: Request, ctx: RouteContext<"/api/cli/projects/[id]/status">) {
  const { id } = await ctx.params;
  return withCli(request, { projectId: id, role: "member" }, async ({ project }) => {
    const name = new URL(request.url).searchParams.get("environment") ?? "development";
    if (!isEnvironmentName(name)) return cliError(400, "invalid_environment", "environment must be production, staging or development.");
    const [envs, usage] = await Promise.all([projectEnvironments(getDb(), project!.id), gateway().usage(project!.id)]);
    const env = envs.find((e) => e.name === name);
    return cliJson({ environment: { name, mode: env?.mode ?? "shadow" }, usage: usage.ok ? usage.data : null });
  });
}

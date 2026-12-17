import { isEnvironmentName } from "@routy/shared";
import { getDb } from "@/db/client";
import { listApiKeys, createApiKey } from "@/server/api-keys-service";
import { cliError, cliJson, readJson, withCli } from "@/server/cli-api";

/** GET /api/cli/projects/{id}/keys: active keys, prefixes only. */
export async function GET(request: Request, ctx: RouteContext<"/api/cli/projects/[id]/keys">) {
  const { id } = await ctx.params;
  return withCli(request, { projectId: id, role: "member" }, async ({ project }) => {
    const keys = await listApiKeys(getDb(), project!.id);
    return cliJson({
      keys: keys.map((k) => ({
        id: k.id,
        name: k.name,
        environment: k.environment,
        display_prefix: k.displayPrefix,
        created_at: k.createdAt,
        created_via: k.createdVia,
      })),
    });
  });
}

/** POST /api/cli/projects/{id}/keys `{environment, name}` → the plaintext once, to this CLI. */
export async function POST(request: Request, ctx: RouteContext<"/api/cli/projects/[id]/keys">) {
  const { id } = await ctx.params;
  return withCli(request, { projectId: id, role: "member" }, async ({ org, project, principal }) => {
    const b = await readJson(request);
    const environment = typeof b?.environment === "string" ? b.environment : "";
    if (!isEnvironmentName(environment)) return cliError(400, "invalid_environment", "environment must be production, staging or development.");
    const k = await createApiKey(
      getDb(),
      { orgId: org.id, projectId: project!.id, userId: principal.userId, actor: "cli" },
      { environment, name: typeof b?.name === "string" ? b.name : undefined },
    );
    return cliJson({ id: k.id, key: k.key, display_prefix: k.displayPrefix, environment: k.environment, name: k.name }, 201);
  });
}

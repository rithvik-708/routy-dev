import { isEnvironmentName, isProviderId } from "@routy/shared";
import { getDb } from "@/db/client";
import { cliError, cliJson, readJson, withCli } from "@/server/cli-api";
import { addCredential } from "@/server/credentials-service";

/**
 * POST /api/cli/projects/{id}/providers `{provider, api_key, scope?, slug?, base_url?, max_tokens_field?, force?}`
 * (2.12.3): the Providers page's logic (verify, encrypt, uniqueness); `force: true` = "Save anyway".
 */
export async function POST(request: Request, ctx: RouteContext<"/api/cli/projects/[id]/providers">) {
  const { id } = await ctx.params;
  return withCli(request, { projectId: id, role: "admin" }, async ({ org, project, principal }) => {
    const b = await readJson(request);
    if (!b || typeof b.provider !== "string" || typeof b.api_key !== "string") return cliError(400, "bad_request", "Send {provider, api_key}.");
    if (!isProviderId(b.provider)) return cliError(400, "invalid_provider", "Unknown provider.");
    const scope = b.scope === undefined || b.scope === null || b.scope === "all" ? null : String(b.scope);
    if (scope !== null && !isEnvironmentName(scope)) return cliError(400, "invalid_scope", "scope must be all, production, staging or development.");
    const maxTokensField = b.max_tokens_field === "max_completion_tokens" ? "max_completion_tokens" : b.max_tokens_field === undefined ? undefined : "max_tokens";

    const r = await addCredential(
      getDb(),
      { orgId: org.id, projectId: project!.id, userId: principal.userId, actor: "cli" },
      {
        provider: b.provider,
        slug: typeof b.slug === "string" ? b.slug : undefined,
        baseUrl: typeof b.base_url === "string" ? b.base_url : undefined,
        maxTokensField,
        apiKey: b.api_key,
        environment: scope,
        force: b.force === true,
      },
    );
    if (!r.ok) return cliError(400, "provider_unreachable", r.message);
    const key = b.api_key.trim();
    return cliJson(
      {
        id: r.credentialId,
        slug: b.provider === "custom" ? String(b.slug) : b.provider,
        last4: key.slice(-4),
        verified: r.verified,
        ...(r.verified || b.provider === "nvidia-nim" ? {} : { verify_error: "Saved without checking: the provider couldn't be reached." }),
      },
      201,
    );
  });
}

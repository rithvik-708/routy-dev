import { getDb } from "@/db/client";
import { revokeApiKey } from "@/server/api-keys-service";
import { UUID_RE } from "@/server/api";
import { cliError, cliJson, withCli } from "@/server/cli-api";

/** DELETE /api/cli/projects/{id}/keys/{keyId}: revoke (api_key_revoked + audit, actor cli). */
export async function DELETE(request: Request, ctx: RouteContext<"/api/cli/projects/[id]/keys/[keyId]">) {
  const { id, keyId } = await ctx.params;
  if (!UUID_RE.test(keyId)) return cliError(404, "not_found", "Key not found.");
  return withCli(request, { projectId: id, role: "member" }, async ({ org, project, principal }) => {
    await revokeApiKey(getDb(), { orgId: org.id, projectId: project!.id, userId: principal.userId, actor: "cli" }, keyId);
    return cliJson({ revoked: true });
  });
}

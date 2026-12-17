import { getDb } from "@/db/client";
import { cliJson, withCli } from "@/server/cli-api";
import { revokeCliToken } from "@/server/cli-auth";

/** POST /api/cli/logout: revokes the calling token (audit cli_token.revoked, actor cli). */
export async function POST(request: Request) {
  return withCli(request, { role: "member" }, async ({ org, principal }) => {
    await revokeCliToken(getDb(), { userId: principal.userId, orgId: org.id, tokenId: principal.tokenId, actor: "cli" });
    return cliJson({ revoked: true });
  });
}

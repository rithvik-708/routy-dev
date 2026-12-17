import { origins } from "@/lib/origins";
import { MIN_CLI_VERSION, cliJson } from "@/server/cli-api";

/** GET /api/cli/config (2.12.3): no auth. */
export async function GET() {
  const { appOrigin, apiOrigin } = origins();
  return cliJson({ api_origin: apiOrigin, app_origin: appOrigin, min_cli_version: MIN_CLI_VERSION });
}

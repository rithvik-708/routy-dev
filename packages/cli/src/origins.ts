import { str, type Parsed } from "./args";
import { CliError, EXIT, versionAtLeast, type Io, type Out } from "./context";
import { failure, request, VERSION } from "./http";

declare const __APP_ORIGIN__: string | undefined;
declare const __API_ORIGIN__: string | undefined;

/**
 * Baked in at build time from ROUTY_APP_ORIGIN / ROUTY_API_ORIGIN (or the dashboard's NEXT_PUBLIC_* names);
 * a build without them points at the local stack, and `prepublishOnly` refuses to publish that.
 */
const BAKED_APP = typeof __APP_ORIGIN__ === "string" && __APP_ORIGIN__ ? __APP_ORIGIN__ : "http://127.0.0.1:3000";
const BAKED_API = typeof __API_ORIGIN__ === "string" && __API_ORIGIN__ ? __API_ORIGIN__ : "http://127.0.0.1:4000";

export interface Origins {
  app: string;
  api: string;
}

function clean(url: string, flag: string): string {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    return u.origin;
  } catch {
    throw new CliError("usage", `${flag} must be a URL like https://routy.dev.`, EXIT.USAGE);
  }
}

/**
 * The app and API origins (2.12.1). `--app-url` / `ROUTY_APP_URL` points at another dashboard, whose
 * `/api/cli/config` names its API origin. `--api-url` / `ROUTY_API_URL` overrides the API origin
 * (local testing against a mock gateway).
 */
export async function resolveOrigins(io: Io, p: Parsed, out: Out): Promise<Origins> {
  const appFlag = str(p, "app-url") ?? io.env.ROUTY_APP_URL;
  const apiFlag = str(p, "api-url") ?? io.env.ROUTY_API_URL;
  let app = BAKED_APP;
  let api = BAKED_API;
  if (appFlag) {
    app = clean(appFlag, "--app-url");
    const r = await request<{ api_origin?: string; app_origin?: string; min_cli_version?: string }>(io, `${app}/api/cli/config`);
    if (r.status >= 500) throw failure(r);
    if (r.status !== 200 || typeof r.body !== "object" || typeof r.body.api_origin !== "string") {
      throw new CliError("bad_app_url", `${app} doesn't look like a Routy dashboard (no /api/cli/config).`, EXIT.ERROR);
    }
    api = r.body.api_origin;
    if (r.body.min_cli_version && !versionAtLeast(VERSION, r.body.min_cli_version)) {
      out.warn(`routy: this CLI (${VERSION}) is older than ${r.body.min_cli_version}, the oldest the server supports. Update: npx -y routy-cli@latest`);
    }
  }
  if (apiFlag) api = clean(apiFlag, "--api-url");
  return { app: app.replace(/\/$/, ""), api: api.replace(/\/$/, "") };
}

import "server-only";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { type AccessOptions, AccessError, type OrgAccess, resolveAccess } from "./access-core";
import { type CliPrincipal, authenticateCliToken } from "./cli-auth";
import { UserError } from "./errors";
import { limits } from "./rate-limit";

/** The oldest CLI the API still serves well; older ones print a warning (2.12.1). */
export const MIN_CLI_VERSION = "0.1.0";

const NO_STORE = { "cache-control": "private, no-store" };

export function cliError(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE });
}

export function cliJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/** The client IP for rate limits and /device: Cloud Run puts it first in X-Forwarded-For. */
export function clientIp(request: Request): string | null {
  const first = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip")?.trim() ?? "";
  return isIP(first) ? first : null;
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

export type CliAccess = OrgAccess & { principal: CliPrincipal };

/**
 * Runs a CLI API handler (2.12.2): `Authorization: Bearer rty_cli_…` (not revoked, not expired),
 * 120 calls/min per token, then the same access rules as the dashboard. UserError → 400.
 */
export async function withCli(request: Request, opts: AccessOptions, run: (a: CliAccess) => Promise<NextResponse>): Promise<NextResponse> {
  const db = getDb();
  const principal = await authenticateCliToken(db, request.headers.get("authorization"));
  if (!principal) return cliError(401, "unauthorized", "Not logged in, or the CLI token expired. Run `routy login`.");
  if (!limits.cliToken.hit(principal.tokenId)) return cliError(429, "rate_limited", "Too many requests. Wait a minute and try again.");
  try {
    const access = await resolveAccess(db, principal.userId, opts);
    return await run({ ...access, principal });
  } catch (e) {
    if (e instanceof AccessError) return cliError(e.status, e.code, e.message);
    if (e instanceof UserError) return cliError(400, e.code === "plan_limit" ? "plan_project_limit" : e.code, e.message);
    console.error("cli api failed:", e instanceof Error ? e.message : e);
    return cliError(500, "server_error", "Something went wrong. Try again.");
  }
}

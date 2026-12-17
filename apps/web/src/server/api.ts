import "server-only";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { environments } from "@/db/schema";
import { mutationRejection } from "@/lib/csrf";
import { appOrigin } from "@/lib/supabase/config";
import { type Access, type AccessOptions, accessErrorResponse, requireAccess } from "./access";
import type { GatewayResult } from "./gateway";

const NO_STORE = { "cache-control": "private, no-store" };

/** Errors for the browser API: `{ "error": { "code", "message" } }` (2.6). */
export function apiError(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE });
}

/**
 * Passes a gateway response through unchanged; any failure becomes 503 gateway_unavailable
 * (2.6). Contract problems are already logged by the client.
 */
export function gatewayResponse<T>(r: GatewayResult<T>): NextResponse {
  if (r.ok) return NextResponse.json(r.data, { headers: NO_STORE });
  return apiError(503, "gateway_unavailable", "Usage data is temporarily unavailable.");
}

/** Runs a handler after requireAccess; access errors become 401/403/404 JSON. */
export async function withAccess(opts: AccessOptions, run: (access: Access) => Promise<NextResponse>): Promise<NextResponse> {
  let access: Access;
  try {
    access = await requireAccess(opts);
  } catch (e) {
    return accessErrorResponse(e);
  }
  return run(access);
}

/** For POST/PATCH/DELETE handlers: JSON only, same origin only (2.6). Null when allowed. */
export function rejectCrossSite(request: Request): NextResponse | null {
  const reason = mutationRejection(request.headers, appOrigin());
  return reason ? apiError(403, "forbidden", reason) : null;
}

/** The gateway doesn't check ownership, so environment ids are checked here first. */
export async function environmentInProject(projectId: string, environmentId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: environments.id })
    .from(environments)
    .where(and(eq(environments.id, environmentId), eq(environments.projectId, projectId)))
    .limit(1);
  return Boolean(row);
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

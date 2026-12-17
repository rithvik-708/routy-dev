import "server-only";
import { notFound, redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { cache } from "react";
import { getDb } from "@/db/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AccessError, type AccessOptions, type OrgAccess, isAdminEmail, resolveAccess } from "./access-core";

export { AccessError, isAdminEmail };
export type { AccessOptions, Role } from "./access-core";

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
}

/** The signed-in user from the verified Supabase JWT, or null. Cached per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  if (!c?.sub || typeof c.email !== "string" || !c.email) return null;
  const meta = (c.user_metadata ?? {}) as Record<string, unknown>;
  const name = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : null;
  return { id: c.sub, email: c.email, name };
});

export type Access = OrgAccess & { user: SessionUser };

/**
 * Every server entry point goes through this (2.3): session, membership, and the project if
 * given. Throws AccessError: 401 signed out, 404 for anything the user can't see, 403 for too
 * low a role.
 */
export async function requireAccess(opts: AccessOptions): Promise<Access> {
  const user = await getSessionUser();
  if (!user) throw new AccessError(401, "unauthorized", "Sign in first.");
  return { user, ...(await resolveAccess(getDb(), user.id, opts)) };
}

/** For pages: signed out → /login?next=…; anything else the user can't open → 404. */
export async function requirePageAccess(opts: AccessOptions, nextPath: string): Promise<Access> {
  try {
    return await requireAccess(opts);
  } catch (e) {
    if (e instanceof AccessError) {
      if (e.status === 401) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
      notFound();
    }
    throw e;
  }
}

/** For route handlers: turns AccessError into `{ error: { code, message } }`. */
export function accessErrorResponse(e: unknown): NextResponse {
  if (e instanceof AccessError) {
    return NextResponse.json({ error: { code: e.code, message: e.message } }, { status: e.status });
  }
  throw e;
}

/** /admin and its APIs: ROUTY_ADMIN_EMAILS only; 404 for everyone else (2.3). */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user || !isAdminEmail(user.email)) notFound();
  return user;
}

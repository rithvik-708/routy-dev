import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { safeNextPath } from "@/lib/safe-next";
import { NEXT_COOKIE, SIGNED_IN_HINT_COOKIE, appOrigin, signedInHintOptions } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ensureAccount } from "@/server/account";

const to = (path: string) => NextResponse.redirect(new URL(path, appOrigin()));

/**
 * Magic-link and OAuth return here (2.3): exchange the code, run first-sign-in setup
 * (idempotent), then go to the saved `next`, else /onboarding (no projects) or /projects.
 */
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code");
  if (!code) return to("/login?error=link");

  const supabase = await createSupabaseServerClient();
  if (!supabase) return to("/login?error=not_configured");

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  const user = data?.user;
  if (error || !user?.email) {
    console.error("auth callback: code exchange failed:", error?.status, error?.code);
    return to("/login?error=link");
  }

  const meta = user.user_metadata ?? {};
  const name = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : null;
  let hasProjects: boolean;
  try {
    ({ hasProjects } = await ensureAccount(getDb(), { id: user.id, email: user.email, name }));
  } catch (e) {
    console.error("auth callback: account setup failed:", e instanceof Error ? e.message : e);
    await supabase.auth.signOut();
    return to("/login?error=account");
  }

  const store = await cookies();
  const next = safeNextPath(store.get(NEXT_COOKIE)?.value);
  store.delete(NEXT_COOKIE);
  store.set(SIGNED_IN_HINT_COOKIE, "1", signedInHintOptions());
  return to(next ?? (hasProjects ? "/projects" : "/onboarding"));
}

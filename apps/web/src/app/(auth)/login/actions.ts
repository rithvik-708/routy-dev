"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNextPath } from "@/lib/safe-next";
import { NEXT_COOKIE, appOrigin, authCookieOptions } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type EmailState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; message: string };

const emailSchema = z.email().max(254);

/** Keeps the validated `next` path for /auth/callback, since the round trip loses the query. */
async function rememberNext(next: FormDataEntryValue | null) {
  const store = await cookies();
  const safe = safeNextPath(typeof next === "string" ? next : null);
  if (safe) store.set(NEXT_COOKIE, safe, { ...authCookieOptions(), maxAge: 600 });
  else store.delete(NEXT_COOKIE);
}

export async function sendMagicLink(_prev: EmailState, form: FormData): Promise<EmailState> {
  const parsed = emailSchema.safeParse(String(form.get("email") ?? "").trim());
  if (!parsed.success) return { status: "error", message: "Enter a valid email address." };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: "Sign-in isn't set up on this server yet." };

  await rememberNext(form.get("next"));
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { emailRedirectTo: `${appOrigin()}/auth/callback`, shouldCreateUser: true },
  });
  if (error) {
    console.error("magic link failed:", error.status, error.code);
    if (error.status === 429) return { status: "error", message: "Too many sign-in emails. Wait a minute and try again." };
    return { status: "error", message: "Couldn't send the sign-in link. Try again." };
  }
  return { status: "sent", email: parsed.data };
}

export async function signInWithProvider(form: FormData): Promise<void> {
  const provider = form.get("provider");
  if (provider !== "google" && provider !== "github") redirect("/login");
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login?error=not_configured");

  await rememberNext(form.get("next"));
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${appOrigin()}/auth/callback` },
  });
  if (error || !data.url) {
    console.error("oauth start failed:", provider, error?.status, error?.code);
    redirect(`/login?error=${provider}_unavailable`);
  }
  redirect(data.url);
}

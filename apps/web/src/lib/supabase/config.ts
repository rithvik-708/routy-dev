/** Supabase settings shared by the proxy, server code and the login page. */

export function supabaseEnv(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && anonKey ? { url, anonKey } : null;
}

export function appOrigin(): string {
  return (process.env.NEXT_PUBLIC_APP_ORIGIN ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
}

/** Auth cookies: httpOnly, sameSite=lax, secure whenever the site is served over https (2.3). */
export function authCookieOptions() {
  return { httpOnly: true, sameSite: "lax" as const, secure: appOrigin().startsWith("https:"), path: "/" };
}

/**
 * A non-secret hint cookie, readable by the landing's nav, saying "a session exists". The
 * session cookies themselves are httpOnly, so the static landing can't see them. It only
 * picks "Sign in" vs "Dashboard"; every real check happens on the server.
 */
export const SIGNED_IN_HINT_COOKIE = "routy_signed_in";

export function signedInHintOptions() {
  return {
    httpOnly: false,
    sameSite: "lax" as const,
    secure: appOrigin().startsWith("https:"),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  };
}

/** Holds the validated `next` path across the magic-link / OAuth round trip (10 minutes). */
export const NEXT_COOKIE = "routy_next";

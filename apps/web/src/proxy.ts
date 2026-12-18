import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { SIGNED_IN_HINT_COOKIE, authCookieOptions, signedInHintOptions, supabaseEnv } from "@/lib/supabase/config";

/**
 * Refreshes the Supabase session on app routes and sends signed-out visitors to /login. Never
 * runs on the landing, /pricing, legal pages or static assets (2.4a): see `config.matcher`.
 * API routes are not redirected; their handlers answer 401 themselves.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const env = supabaseEnv();
  let signedIn = false;

  if (env) {
    const supabase = createServerClient(env.url, env.anonKey, {
      cookieOptions: authCookieOptions(),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    });
    // Validates the JWT (and refreshes it when needed). Don't run code between client
    // creation and this call.
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims?.sub);
  }

  const isApi = request.nextUrl.pathname.startsWith("/api/");
  if (!signedIn && !isApi) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    const redirect = NextResponse.redirect(login);
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    redirect.cookies.delete(SIGNED_IN_HINT_COOKIE);
    return redirect;
  }

  if (signedIn && request.cookies.get(SIGNED_IN_HINT_COOKIE)?.value !== "1") {
    response.cookies.set(SIGNED_IN_HINT_COOKIE, "1", signedInHintOptions());
  } else if (!signedIn && request.cookies.has(SIGNED_IN_HINT_COOKIE)) {
    response.cookies.delete(SIGNED_IN_HINT_COOKIE);
  }
  return response;
}

export const config = {
  matcher: [
    "/projects/:path*",
    "/onboarding/:path*",
    "/p/:path*",
    "/account/:path*",
    "/billing/:path*",
    "/invite/:path*",
    "/admin/:path*",
    "/device/:path*",
    // Every API route except /api/health and /api/webhooks/*.
    "/api/((?!health$|health/|webhooks/).*)",
  ],
};

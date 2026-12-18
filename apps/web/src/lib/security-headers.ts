/**
 * Security headers (spec 2.1) for next.config. Pure, so the rules are unit-tested.
 *
 * `ROUTY_CSP_REPORT_ONLY=1` (set at build and at runtime, for the Razorpay test-mode run only):
 * the full policy is sent as Content-Security-Policy-Report-Only with reports to
 * /api/csp-report, and only `frame-ancestors 'none'` is enforced, so Checkout can load whatever
 * it needs and every address it uses is reported. Every path, not just /billing: a client-side
 * navigation to /billing keeps the policy of the page it started on. Allow exactly the
 * reported addresses, then build without the flag.
 */

type Env = Readonly<Record<string, string | undefined>>;

/** Razorpay Checkout (dashboard 2.10.3) loads from these origins. */
export const RAZORPAY_ORIGINS = ["https://checkout.razorpay.com", "https://api.razorpay.com"];
export const CSP_REPORT_PATH = "/api/csp-report";

export function cspReportOnly(env: Env): boolean {
  return env.ROUTY_CSP_REPORT_ONLY === "1";
}

export function contentSecurityPolicy(env: Env): string {
  const isDev = env.NODE_ENV === "development";
  const supabase = env.NEXT_PUBLIC_SUPABASE_URL ? [new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin] : [];
  // No 'unsafe-eval' in production (2.1); `next dev` needs it for React's dev tooling.
  // 'unsafe-inline' scripts: Next's inline bootstrap on statically rendered pages (2.4a).
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval' " : ""}${RAZORPAY_ORIGINS.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${[...RAZORPAY_ORIGINS, ...supabase].join(" ")}`,
    `frame-src ${RAZORPAY_ORIGINS.join(" ")}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    // OAuth sign-in posts to a server action that redirects to Supabase Auth; without JS that
    // is a form navigation, so Supabase's origin must be allowed here too.
    `form-action 'self' ${supabase.join(" ")}`.trim(),
  ].join("; ");
}

export interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

export function securityHeaderRules(env: Env): HeaderRule[] {
  const csp = contentSecurityPolicy(env);
  const rules: HeaderRule[] = [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
  ];
  if (cspReportOnly(env)) {
    // A later rule's header with the same key overrides the earlier one (Next.js headers()).
    rules.push({
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "Content-Security-Policy-Report-Only", value: `${csp}; report-uri ${CSP_REPORT_PATH}` },
      ],
    });
  }
  return rules;
}

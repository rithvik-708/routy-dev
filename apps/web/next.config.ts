import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { checkLegalForBuild } from "./src/lib/legal";

const isDev = process.env.NODE_ENV === "development";

/** Razorpay Checkout (dashboard 2.10.3) loads from these origins. */
const RAZORPAY = ["https://checkout.razorpay.com", "https://api.razorpay.com"];
/** The browser Supabase client talks to Auth for session refresh (inlined at build time). */
const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL ? [new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin] : [];

/**
 * No 'unsafe-eval' in production (spec 2.1); `next dev` needs it for React's dev tooling.
 * 'unsafe-inline' scripts are required by Next's inline bootstrap on statically rendered
 * pages: nonces would force every marketing page to render dynamically (spec 2.4a).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval' " : ""}${RAZORPAY.join(" ")}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${[...RAZORPAY, ...SUPABASE].join(" ")}`,
  `frame-src ${RAZORPAY.join(" ")}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  // Monorepo: trace workspace packages from the repo root into the standalone output.
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  transpilePackages: ["@routy/shared"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

/** Spec 2.13: a deploy build (ROUTY_REQUIRE_LEGAL=1) fails while a legal placeholder is left. */
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) checkLegalForBuild(process.env);
  return nextConfig;
}

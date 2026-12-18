import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { checkLegalForBuild } from "./src/lib/legal";
import { securityHeaderRules } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  // Monorepo: trace workspace packages from the repo root into the standalone output.
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  transpilePackages: ["@routy/shared"],
  // The dev server only serves its scripts to localhost; Supabase Auth redirects back to
  // 127.0.0.1 (the allowed redirect URL), so allow it too. No effect on production builds.
  allowedDevOrigins: ["127.0.0.1"],
  async headers() {
    // CSP, HSTS, referrer and nosniff (2.1); see src/lib/security-headers.ts.
    return securityHeaderRules(process.env);
  },
};

/** Spec 2.13: a deploy build (ROUTY_REQUIRE_LEGAL=1) fails while a legal placeholder is left. */
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) checkLegalForBuild(process.env);
  return nextConfig;
}

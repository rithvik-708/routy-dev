import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaderRules } from "./security-headers";

const prod = { NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" };

describe("security headers (2.1)", () => {
  it("one enforced policy everywhere; no unsafe-eval in production; Razorpay and Supabase allowed", () => {
    const rules = securityHeaderRules(prod);
    expect(rules.map((r) => r.source)).toEqual(["/:path*"]);
    const csp = rules[0].headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-src https://checkout.razorpay.com https://api.razorpay.com");
    expect(csp).toContain("connect-src 'self' https://checkout.razorpay.com https://api.razorpay.com https://abc.supabase.co");
    expect(contentSecurityPolicy({ NODE_ENV: "development" })).toContain("'unsafe-eval'");
  });

  it("ROUTY_CSP_REPORT_ONLY=1: every page reports the full policy and enforces only frame-ancestors", () => {
    const rules = securityHeaderRules({ ...prod, ROUTY_CSP_REPORT_ONLY: "1" });
    // The later rule's headers override the earlier one's with the same key (Next.js headers()).
    expect(rules.map((r) => r.source)).toEqual(["/:path*", "/:path*"]);
    const billing = Object.fromEntries(rules[1].headers.map((h) => [h.key, h.value]));
    expect(billing["Content-Security-Policy"]).toBe("frame-ancestors 'none'");
    expect(billing["Content-Security-Policy-Report-Only"]).toBe(`${contentSecurityPolicy(prod)}; report-uri /api/csp-report`);
  });
});

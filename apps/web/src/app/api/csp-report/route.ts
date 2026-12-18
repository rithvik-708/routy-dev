import { cspReportOnly } from "@/lib/security-headers";

export const dynamic = "force-dynamic";

const MAX_BODY = 20_000;
const clip = (v: unknown) => (typeof v === "string" ? v.slice(0, 300) : "");

/**
 * CSP violation reports, only while ROUTY_CSP_REPORT_ONLY=1 (the Razorpay test-mode run);
 * 404 otherwise. Logs one line per violation: the directive and the blocked address.
 */
export async function POST(request: Request) {
  if (!cspReportOnly(process.env)) return new Response(null, { status: 404 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response(null, { status: 413 });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  // `application/csp-report` sends {"csp-report": {...}}; the Reporting API sends [{body: {...}}].
  const items = Array.isArray(parsed) ? parsed.map((r) => (r as { body?: unknown })?.body) : [(parsed as Record<string, unknown>)?.["csp-report"]];
  for (const r of items.slice(0, 20)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const directive = clip(o["effective-directive"] ?? o.effectiveDirective ?? o["violated-directive"]);
    const blocked = clip(o["blocked-uri"] ?? o.blockedURL);
    console.warn(`csp-report: ${directive} blocked ${blocked}`);
  }
  return new Response(null, { status: 204 });
}

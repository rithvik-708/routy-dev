import { getDb } from "@/db/client";
import { appOrigin } from "@/lib/supabase/config";
import { type WebhookEnvelope, handleWebhook } from "@/server/billing-service";
import { mailerFromEnv } from "@/server/email";
import { sendBillingEmail } from "@/server/emails-service";
import { webhookSignatureValid } from "@/server/razorpay";

export const dynamic = "force-dynamic";

const MAX_BODY = 1_000_000;
const EVENT_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
const bad = (message: string) => Response.json({ error: { code: "bad_request", message } }, { status: 400 });

/**
 * Razorpay webhooks (2.10.4). No session and no Origin check: the HMAC of the raw body is the
 * authentication. With RAZORPAY_WEBHOOK_SECRET unset, every request is rejected. The body and
 * the signature are never logged.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return bad("Body too large.");
  if (!webhookSignatureValid(process.env.RAZORPAY_WEBHOOK_SECRET?.trim(), raw, request.headers.get("x-razorpay-signature"))) {
    console.warn("razorpay webhook: signature check failed");
    return bad("Bad signature.");
  }
  const eventId = request.headers.get("x-razorpay-event-id");
  if (!eventId || !EVENT_ID_RE.test(eventId)) return bad("Missing x-razorpay-event-id.");
  let envelope: WebhookEnvelope;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return bad("Body must be a JSON object.");
    envelope = parsed as WebhookEnvelope;
  } catch {
    return bad("Body must be JSON.");
  }
  try {
    const db = getDb();
    const outcome = await handleWebhook(db, eventId, envelope, {
      planIdFounding: process.env.RAZORPAY_PLAN_ID_FOUNDING?.trim() || undefined,
      // Payment failed / subscription active (2.16), once per event.
      afterCommit: (t) => sendBillingEmail(db, mailerFromEnv(), t, appOrigin()),
    });
    return Response.json({ ok: true, outcome });
  } catch (e) {
    console.error(`razorpay webhook ${eventId} failed:`, e instanceof Error ? e.message : e);
    return Response.json({ error: { code: "internal", message: "Not processed; retry." } }, { status: 500 });
  }
}

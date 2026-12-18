import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Razorpay Subscriptions (spec 2.10, checked against Razorpay's docs on 2026-12-18):
 * configuration, the two signature checks and a small fetch client. No SDK dependency.
 * Nothing here ever logs or returns a key secret, a webhook secret or a signature.
 */

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  planIdList: string;
  planIdFounding: string;
}

type Env = Readonly<Record<string, string | undefined>>;

/** All five RAZORPAY_* variables, or null: billing is then shown as unavailable. */
export function razorpayConfig(env: Env): RazorpayConfig | null {
  const keyId = env.RAZORPAY_KEY_ID?.trim();
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET?.trim();
  const planIdList = env.RAZORPAY_PLAN_ID_LIST?.trim();
  const planIdFounding = env.RAZORPAY_PLAN_ID_FOUNDING?.trim();
  if (!keyId || !keySecret || !webhookSecret || !planIdList || !planIdFounding) return null;
  return { keyId, keySecret, webhookSecret, planIdList, planIdFounding };
}

export function hmacSha256Hex(secret: string, message: string): string {
  return createHmac("sha256", secret).update(message, "utf8").digest("hex");
}

/** Constant-time comparison of a hex HMAC with what the caller sent. */
export function signatureMatches(expectedHex: string, given: string | null | undefined): boolean {
  if (!given || !/^[0-9a-f]+$/i.test(given)) return false;
  const a = Buffer.from(expectedHex, "hex");
  const b = Buffer.from(given.toLowerCase(), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Checkout success (2.10.3 step 4): HMAC_SHA256(key_secret, payment_id + "|" + subscription_id).
 * Razorpay's docs: the subscription id must be the one stored on our side, not the one the
 * browser sends back.
 */
export function checkoutSignatureValid(keySecret: string, paymentId: string, subscriptionId: string, signature: string): boolean {
  return signatureMatches(hmacSha256Hex(keySecret, `${paymentId}|${subscriptionId}`), signature);
}

/** Webhook (2.10.4): HMAC_SHA256(webhook_secret, raw body) hex in X-Razorpay-Signature. */
export function webhookSignatureValid(webhookSecret: string | undefined, rawBody: string, signature: string | null): boolean {
  if (!webhookSecret) return false;
  return signatureMatches(hmacSha256Hex(webhookSecret, rawBody), signature);
}

/** The fields of a Razorpay subscription entity that we read. Epoch seconds. */
export interface RazorpaySubscription {
  id: string;
  plan_id: string;
  status: string;
  short_url?: string | null;
  current_start?: number | null;
  current_end?: number | null;
  start_at?: number | null;
  notes?: Record<string, unknown> | unknown[] | null;
}

export interface CreateSubscriptionParams {
  planId: string;
  orgId: string;
  /** Epoch seconds; omitted = start right after the authorisation payment. */
  startAt?: number;
  /** Switching to the founding price: the subscription this one replaces (kept in notes). */
  switchFrom?: string;
}

/** What billing needs from Razorpay. Injected, so tests and CI never call the real API. */
export interface RazorpayClient {
  createSubscription(p: CreateSubscriptionParams): Promise<RazorpaySubscription>;
  fetchSubscription(id: string): Promise<RazorpaySubscription>;
  cancelSubscription(id: string, atCycleEnd: boolean): Promise<RazorpaySubscription>;
}

export class RazorpayError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "RazorpayError";
  }
}

const API = "https://api.razorpay.com/v1";
const TIMEOUT_MS = 10_000;
const ID_RE = /^[A-Za-z0-9_]{1,64}$/;

/** Basic auth with key id and secret; 10 s timeout. Errors carry Razorpay's description only. */
export function httpRazorpayClient(cfg: Pick<RazorpayConfig, "keyId" | "keySecret">, fetchImpl: typeof fetch = fetch): RazorpayClient {
  const auth = `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString("base64")}`;
  async function call(path: string, body?: unknown): Promise<RazorpaySubscription> {
    let res: Response;
    try {
      res = await fetchImpl(`${API}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: body === undefined ? { authorization: auth } : { authorization: auth, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: "error",
      });
    } catch (e) {
      throw new RazorpayError(0, e instanceof Error && e.name === "TimeoutError" ? "Razorpay timed out." : "Couldn't reach Razorpay.");
    }
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      const err = json?.error as { description?: unknown } | undefined;
      const description = typeof err?.description === "string" ? err.description.slice(0, 200) : `HTTP ${res.status}`;
      throw new RazorpayError(res.status, `Razorpay refused the request: ${description}`);
    }
    if (!json || typeof json.id !== "string" || !ID_RE.test(json.id)) {
      throw new RazorpayError(res.status, "Razorpay sent an unexpected response.");
    }
    return json as unknown as RazorpaySubscription;
  }
  return {
    createSubscription: (p) =>
      call("/subscriptions", {
        plan_id: p.planId,
        total_count: 120,
        quantity: 1,
        customer_notify: true,
        notes: p.switchFrom ? { org_id: p.orgId, switch_from: p.switchFrom } : { org_id: p.orgId },
        ...(p.startAt !== undefined ? { start_at: p.startAt } : {}),
      }),
    fetchSubscription: (id) => {
      if (!ID_RE.test(id)) return Promise.reject(new RazorpayError(400, "Bad subscription id."));
      return call(`/subscriptions/${id}`);
    },
    cancelSubscription: (id, atCycleEnd) => {
      if (!ID_RE.test(id)) return Promise.reject(new RazorpayError(400, "Bad subscription id."));
      return call(`/subscriptions/${id}/cancel`, { cancel_at_cycle_end: atCycleEnd });
    },
  };
}

export function fromEpoch(s: number | null | undefined): Date | null {
  return typeof s === "number" && Number.isFinite(s) && s > 0 ? new Date(s * 1000) : null;
}

import { describe, expect, it, vi } from "vitest";
import {
  RazorpayError,
  checkoutSignatureValid,
  fromEpoch,
  httpRazorpayClient,
  razorpayConfig,
  signatureMatches,
  webhookSignatureValid,
} from "./razorpay";

// Pinned vectors, computed with `openssl dgst -sha256 -hmac <secret>` (not with this code).
const CHECKOUT = {
  secret: "rzp_test_secret_routy",
  paymentId: "pay_29QQoUBi66xm2f",
  subscriptionId: "sub_00000000000001",
  signature: "d81a69ca7adf8781670c49965466c6c636aaae53cf16ff3529d19d20f09c0a0a",
};
const WEBHOOK = {
  secret: "whsec_routy_test",
  body: '{"entity":"event","event":"subscription.activated","created_at":1767225600}',
  signature: "7611f59ce73989dcf87c870c9f984e4eda274854898760c7970b6b27ce23a7b1",
};

describe("Checkout signature (2.10.3 step 4)", () => {
  it("accepts the pinned vector", () => {
    expect(checkoutSignatureValid(CHECKOUT.secret, CHECKOUT.paymentId, CHECKOUT.subscriptionId, CHECKOUT.signature)).toBe(true);
    expect(checkoutSignatureValid(CHECKOUT.secret, CHECKOUT.paymentId, CHECKOUT.subscriptionId, CHECKOUT.signature.toUpperCase())).toBe(true);
  });
  it("rejects a changed payment, subscription, secret or signature", () => {
    const { secret, paymentId, subscriptionId, signature } = CHECKOUT;
    expect(checkoutSignatureValid(secret, "pay_other", subscriptionId, signature)).toBe(false);
    expect(checkoutSignatureValid(secret, paymentId, "sub_other", signature)).toBe(false);
    expect(checkoutSignatureValid("other", paymentId, subscriptionId, signature)).toBe(false);
    expect(checkoutSignatureValid(secret, paymentId, subscriptionId, `${signature.slice(0, -1)}b`)).toBe(false);
    expect(checkoutSignatureValid(secret, paymentId, subscriptionId, signature.slice(0, 32))).toBe(false);
    expect(checkoutSignatureValid(secret, paymentId, subscriptionId, "")).toBe(false);
    expect(checkoutSignatureValid(secret, paymentId, subscriptionId, "zz")).toBe(false);
  });
});

describe("webhook signature (2.10.4)", () => {
  it("accepts the pinned vector over the raw body", () => {
    expect(webhookSignatureValid(WEBHOOK.secret, WEBHOOK.body, WEBHOOK.signature)).toBe(true);
  });
  it("rejects a re-serialised body, a missing header and an unset secret", () => {
    const reserialised = JSON.stringify(JSON.parse(WEBHOOK.body), null, 1);
    expect(webhookSignatureValid(WEBHOOK.secret, reserialised, WEBHOOK.signature)).toBe(false);
    expect(webhookSignatureValid(WEBHOOK.secret, WEBHOOK.body, null)).toBe(false);
    expect(webhookSignatureValid(undefined, WEBHOOK.body, WEBHOOK.signature)).toBe(false);
    expect(webhookSignatureValid("", WEBHOOK.body, WEBHOOK.signature)).toBe(false);
  });
  it("compares only equal-length hex", () => {
    expect(signatureMatches("abcd", "abcd")).toBe(true);
    expect(signatureMatches("abcd", "abcdab")).toBe(false);
    expect(signatureMatches("abcd", "ab cd")).toBe(false);
  });
});

describe("razorpayConfig", () => {
  const full = {
    RAZORPAY_KEY_ID: "rzp_test_x",
    RAZORPAY_KEY_SECRET: "s",
    RAZORPAY_WEBHOOK_SECRET: "w",
    RAZORPAY_PLAN_ID_LIST: "plan_list",
    RAZORPAY_PLAN_ID_FOUNDING: "plan_founding",
  };
  it("needs all five variables", () => {
    expect(razorpayConfig(full)).toEqual({
      keyId: "rzp_test_x",
      keySecret: "s",
      webhookSecret: "w",
      planIdList: "plan_list",
      planIdFounding: "plan_founding",
    });
    for (const k of Object.keys(full)) expect(razorpayConfig({ ...full, [k]: " " })).toBeNull();
    expect(razorpayConfig({})).toBeNull();
  });
});

describe("httpRazorpayClient (fake fetch; never the real API)", () => {
  const cfg = { keyId: "rzp_test_id", keySecret: "very-secret" };
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

  it("creates a subscription with basic auth and the spec's fields", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => ok({ id: "sub_1", plan_id: "plan_list", status: "created", short_url: "https://rzp.io/i/x" }));
    const rz = httpRazorpayClient(cfg, fetchImpl);
    const sub = await rz.createSubscription({ planId: "plan_list", orgId: "org-1", startAt: 1767225600 });
    expect(sub.id).toBe("sub_1");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.razorpay.com/v1/subscriptions");
    expect((init?.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from("rzp_test_id:very-secret").toString("base64")}`);
    expect(JSON.parse(String(init?.body))).toEqual({
      plan_id: "plan_list",
      total_count: 120,
      quantity: 1,
      customer_notify: true,
      notes: { org_id: "org-1" },
      start_at: 1767225600,
    });
  });

  it("omits start_at when not given; cancels with cancel_at_cycle_end", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => ok({ id: "sub_1", plan_id: "p", status: "active" }));
    const rz = httpRazorpayClient(cfg, fetchImpl);
    await rz.createSubscription({ planId: "p", orgId: "o" });
    expect(JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))).not.toHaveProperty("start_at");
    await rz.cancelSubscription("sub_1", true);
    expect(fetchImpl.mock.calls[1][0]).toBe("https://api.razorpay.com/v1/subscriptions/sub_1/cancel");
    expect(JSON.parse(String(fetchImpl.mock.calls[1][1]?.body))).toEqual({ cancel_at_cycle_end: true });
    await expect(rz.cancelSubscription("../x", true)).rejects.toBeInstanceOf(RazorpayError);
    await rz.fetchSubscription("sub_1");
    expect(fetchImpl.mock.calls[2][0]).toBe("https://api.razorpay.com/v1/subscriptions/sub_1");
    expect(fetchImpl.mock.calls[2][1]).toMatchObject({ method: "GET", body: undefined });
    await expect(rz.fetchSubscription("sub_1/../x")).rejects.toBeInstanceOf(RazorpayError);
  });

  it("errors carry Razorpay's description, never the secret", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ error: { description: "The id provided does not exist" } }), { status: 400 }),
    );
    const err = await httpRazorpayClient(cfg, fetchImpl)
      .cancelSubscription("sub_1", true)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RazorpayError);
    expect((err as Error).message).toContain("The id provided does not exist");
    expect((err as Error).message).not.toContain("very-secret");
    const down = httpRazorpayClient(cfg, async () => {
      throw new TypeError("fetch failed");
    });
    await expect(down.createSubscription({ planId: "p", orgId: "o" })).rejects.toThrow("Couldn't reach Razorpay.");
  });
});

describe("fromEpoch", () => {
  it("converts seconds and rejects junk", () => {
    expect(fromEpoch(1767225600)?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(fromEpoch(null)).toBeNull();
    expect(fromEpoch(0)).toBeNull();
  });
});

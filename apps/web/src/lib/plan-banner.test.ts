import { describe, expect, it } from "vitest";
import { type PlanBannerInput, planBanner, razorpayLink } from "./plan-banner";

const NOW = new Date("2026-12-18T06:30:00Z");
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const base: PlanBannerInput = { plan: "free", trialEndsAt: days(10), planGraceUntil: null, subscription: null };
const sub = (s: Partial<NonNullable<PlanBannerInput["subscription"]>>): PlanBannerInput["subscription"] => ({
  status: "active",
  cancelAtCycleEnd: false,
  currentEnd: days(20),
  shortUrl: "https://rzp.io/i/abc",
  ...s,
});

describe("plan banners (2.10.5)", () => {
  it("no banner early in the trial", () => {
    expect(planBanner(base, NOW)).toBeNull();
  });
  it("trial ending, at 4 days or less", () => {
    expect(planBanner({ ...base, trialEndsAt: days(3.2) }, NOW)).toMatchObject({
      kind: "trial_ending",
      text: "Your Pro trial ends in 4 days. Subscribe to keep routing, 3 projects and 90-day history.",
      cta: { label: "Subscribe", href: "/billing" },
    });
    expect(planBanner({ ...base, trialEndsAt: days(0.5) }, NOW)?.text).toBe(
      "Your Pro trial ends in 1 day. Subscribe to keep routing, 3 projects and 90-day history.",
    );
    expect(planBanner({ ...base, trialEndsAt: days(4.5) }, NOW)).toBeNull();
  });
  it("no trial banner once subscribed (start_at = trial end)", () => {
    expect(planBanner({ ...base, trialEndsAt: days(2), subscription: sub({ status: "authenticated", currentEnd: null }) }, NOW)).toBeNull();
    // An abandoned Checkout doesn't count.
    expect(planBanner({ ...base, trialEndsAt: days(2), subscription: sub({ status: "created" }) }, NOW)?.kind).toBe("trial_ending");
  });
  it("trial ended, never subscribed", () => {
    const b = planBanner({ ...base, trialEndsAt: days(-1) }, NOW);
    expect(b).toMatchObject({
      kind: "trial_ended",
      text: "Your Pro trial has ended. You're on Free now; nothing broke, and your keys still work.",
    });
    expect(planBanner({ ...base, trialEndsAt: days(-1), subscription: sub({ status: "expired" }) }, NOW)?.kind).toBe("trial_ended");
    expect(planBanner({ ...base, trialEndsAt: days(-40), subscription: sub({ status: "completed" }) }, NOW)).toBeNull();
  });
  it("pending: payment failed, Razorpay retrying, with the hosted link", () => {
    expect(planBanner({ ...base, plan: "pro", subscription: sub({ status: "pending" }) }, NOW)).toEqual({
      kind: "payment_pending",
      tone: "red",
      text: "Payment failed. Razorpay will retry. Update your payment method.",
      cta: { label: "Update payment method", href: "https://rzp.io/i/abc", external: true },
    });
  });
  it("halted in grace: Pro stays on until the grace end, [Fix payment]", () => {
    const b = planBanner({ ...base, trialEndsAt: days(-30), planGraceUntil: days(6), subscription: sub({ status: "halted" }) }, NOW);
    expect(b?.text).toBe("Payment failed. Pro stays on until 24 Dec 2026.");
    expect(b?.cta).toEqual({ label: "Fix payment", href: "https://rzp.io/i/abc", external: true });
  });
  it("halted after the grace: the trial-ended banner doesn't come back", () => {
    expect(planBanner({ ...base, trialEndsAt: days(-30), planGraceUntil: days(-1), subscription: sub({ status: "halted" }) }, NOW)).toBeNull();
  });
  it("cancel requested (still active) and cancelled: Pro ends on {date}", () => {
    expect(planBanner({ ...base, plan: "pro", subscription: sub({ cancelAtCycleEnd: true, currentEnd: days(5) }) }, NOW)?.text).toBe(
      "Pro ends on 23 Dec 2026.",
    );
    expect(planBanner({ ...base, trialEndsAt: days(-30), planGraceUntil: days(5), subscription: sub({ status: "cancelled" }) }, NOW)?.text).toBe(
      "Pro ends on 23 Dec 2026.",
    );
  });
  it("active Pro and Enterprise: nothing", () => {
    expect(planBanner({ ...base, plan: "pro", subscription: sub({}) }, NOW)).toBeNull();
    expect(planBanner({ ...base, plan: "enterprise", trialEndsAt: days(-1) }, NOW)).toBeNull();
  });
  it("links only to Razorpay over https", () => {
    expect(razorpayLink("https://rzp.io/i/abc")).toBe("https://rzp.io/i/abc");
    expect(razorpayLink("https://x.razorpay.com/p")).toBe("https://x.razorpay.com/p");
    expect(razorpayLink("http://rzp.io/i/abc")).toBeNull();
    expect(razorpayLink("https://evil.example/rzp.io")).toBeNull();
    expect(razorpayLink("javascript:alert(1)")).toBeNull();
  });
});

import { formatDay } from "./format";

/** The plan banners of spec 2.10.5, shown at the top of every app page. Texts are the spec's. */

export interface PlanBannerInput {
  plan: "free" | "pro" | "enterprise";
  trialEndsAt: Date | null;
  planGraceUntil: Date | null;
  subscription: {
    status: "created" | "authenticated" | "active" | "pending" | "halted" | "cancelled" | "completed" | "expired";
    cancelAtCycleEnd: boolean;
    currentEnd: Date | null;
    shortUrl: string | null;
  } | null;
}

export interface PlanBanner {
  kind: "trial_ending" | "trial_ended" | "payment_pending" | "payment_halted" | "pro_ends";
  tone: "amber" | "red";
  text: string;
  cta?: { label: string; href: string; external: boolean };
}

const DAY_MS = 86_400_000;
export const TRIAL_BANNER_DAYS = 4;

const SUBSCRIBE = { label: "Subscribe", href: "/billing", external: false };

/** Razorpay's hosted page for the subscription; only https links on razorpay domains. */
export function razorpayLink(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "rzp.io" || u.hostname.endsWith(".razorpay.com")) ? u.toString() : null;
  } catch {
    return null;
  }
}

export function planBanner(s: PlanBannerInput, now: Date): PlanBanner | null {
  if (s.plan === "enterprise") return null;
  const sub = s.subscription;
  const grace = s.planGraceUntil && s.planGraceUntil > now ? s.planGraceUntil : null;

  if (sub?.status === "pending") {
    const href = razorpayLink(sub.shortUrl);
    return {
      kind: "payment_pending",
      tone: "red",
      text: "Payment failed. Razorpay will retry. Update your payment method.",
      ...(href ? { cta: { label: "Update payment method", href, external: true } } : {}),
    };
  }
  if (sub?.status === "halted" && grace) {
    const href = razorpayLink(sub.shortUrl);
    return {
      kind: "payment_halted",
      tone: "red",
      text: `Payment failed. Pro stays on until ${formatDay(grace.toISOString())}.`,
      ...(href ? { cta: { label: "Fix payment", href, external: true } } : {}),
    };
  }
  // Cancel requested: the subscription stays `active` until the cycle ends.
  if ((sub?.status === "active" || sub?.status === "authenticated") && sub.cancelAtCycleEnd && sub.currentEnd && sub.currentEnd > now) {
    return { kind: "pro_ends", tone: "amber", text: `Pro ends on ${formatDay(sub.currentEnd.toISOString())}.` };
  }
  if (sub?.status === "cancelled" && grace) {
    return { kind: "pro_ends", tone: "amber", text: `Pro ends on ${formatDay(grace.toISOString())}.` };
  }
  if (sub?.status === "active" || sub?.status === "authenticated" || s.plan === "pro") return null;

  const trial = s.trialEndsAt;
  if (trial && trial > now) {
    const n = Math.ceil((trial.getTime() - now.getTime()) / DAY_MS);
    if (n > TRIAL_BANNER_DAYS) return null;
    return {
      kind: "trial_ending",
      tone: "amber",
      text: `Your Pro trial ends in ${n} ${n === 1 ? "day" : "days"}. Subscribe to keep routing, 3 projects and 90-day history.`,
      cta: SUBSCRIBE,
    };
  }
  // Trial over and never subscribed (no subscription, or one that never started).
  if (trial && !grace && (!sub || sub.status === "created" || sub.status === "expired")) {
    return {
      kind: "trial_ended",
      tone: "amber",
      text: "Your Pro trial has ended. You're on Free now; nothing broke, and your keys still work.",
      cta: SUBSCRIBE,
    };
  }
  return null;
}

import { describe, expect, it } from "vitest";
import { type BillingTransition, billingEmailFor } from "./emails-service";

const t = (from: BillingTransition["from"], to: BillingTransition["to"]): BillingTransition => ({
  eventId: "evt_1",
  orgId: "o",
  subscriptionId: "sub_1",
  from,
  to,
  graceUntil: null,
  currentEnd: null,
  shortUrl: null,
});
const subject = (x: BillingTransition) => billingEmailFor(x, "https://app.routy.test")?.subject ?? null;

describe("which webhook transitions send an email (2.16)", () => {
  it("payment failed on entering pending or halted", () => {
    expect(subject(t("active", "pending"))).toBe("Your Routy payment failed");
    expect(subject(t("pending", "halted"))).toBe("Your Routy payment failed");
    expect(subject(t("pending", "pending"))).toBeNull();
  });
  it("subscription active on the first activation only", () => {
    expect(subject(t("authenticated", "active"))).toBe("Your Routy Pro subscription is active");
    expect(subject(t("created", "active"))).toBe("Your Routy Pro subscription is active");
    expect(subject(t("pending", "active"))).toBeNull();
    expect(subject(t("halted", "active"))).toBeNull();
    expect(subject(t("active", "active"))).toBeNull();
  });
  it("nothing for the rest", () => {
    for (const to of ["authenticated", "cancelled", "completed", "expired"] as const) expect(subject(t("active", to))).toBeNull();
  });
});

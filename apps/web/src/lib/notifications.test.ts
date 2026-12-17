import { describe, expect, it } from "vitest";
import { type UsageSnapshot, notificationPlan, toastKey } from "./notifications";

const base: UsageSnapshot = {
  project_id: "p1",
  day: "2026-12-27",
  limit: 5000,
  requests: 4100,
  unanalysed_requests: 0,
  state: "ok",
  exceeded_at: null,
  dismissed: { limit_warning: false, limit_exceeded: false, limit_blocked: false },
};
const plan = (u: Partial<UsageSnapshot>, toastSeen = false) => notificationPlan({ ...base, ...u }, "demo", { userId: "u1", toastSeen });

describe("usage notifications (2.9)", () => {
  it("shows nothing for ok, or when there's no limit (Pro/Enterprise)", () => {
    expect(plan({ state: "ok" })).toEqual({ bell: null, toast: null, modal: null, banner: null });
    expect(plan({ state: "exceeded", limit: null })).toEqual({ bell: null, toast: null, modal: null, banner: null });
  });

  it("warning: bell item and one toast, no modal or banner", () => {
    const p = plan({ state: "warning", requests: 4100 });
    expect(p.bell).toEqual({ text: "demo: 80% of today's limit used (4,100/5,000)", urgent: false });
    expect(p.toast).toEqual({ key: "routy:toast:u1:p1:2026-12-27:warning", tone: "warning", text: "demo has used 80% of today's request limit." });
    expect(p.modal).toBeNull();
    expect(p.banner).toBeNull();
    expect(plan({ state: "warning" }, true).toast).toBeNull();
  });

  it("exceeded: red-dot bell, toast, modal until dismissed, amber banner until reset", () => {
    const u = { state: "exceeded" as const, requests: 5321, unanalysed_requests: 321, exceeded_at: "2026-12-27T09:02:13Z" };
    const p = plan(u);
    expect(p.bell).toEqual({ text: "demo: daily limit reached at 2:32 pm IST", urgent: true });
    expect(p.toast?.text).toBe("Daily limit reached on demo. Requests still go through but aren't analysed.");
    expect(p.modal).toEqual({
      kind: "limit_exceeded",
      title: "You've hit today's request limit",
      body:
        "demo reached 5,000 requests today at 2:32 pm IST. Your app is fine: Routy keeps forwarding every request to your provider. " +
        "But requests after that aren't analysed, so they won't show up in your history or savings. 321 so far. The limit resets at 5:30 am IST.",
    });
    expect(p.banner).toEqual({
      tone: "amber",
      text: "Daily limit reached at 2:32 pm IST. 321 requests weren't analysed. Resets 5:30 am IST.",
      cta: "Upgrade",
    });
    const dismissed = plan({ ...u, dismissed: { limit_warning: false, limit_exceeded: true, limit_blocked: false } });
    expect(dismissed.modal).toBeNull();
    expect(dismissed.banner).not.toBeNull();
  });

  it("blocked: its own modal even after the exceeded one was dismissed, red banner", () => {
    const p = plan({
      state: "blocked",
      requests: 50001,
      exceeded_at: "2026-12-27T09:02:13Z",
      dismissed: { limit_warning: false, limit_exceeded: true, limit_blocked: false },
    });
    expect(p.bell).toEqual({ text: "demo: requests are being rejected", urgent: true });
    expect(p.toast?.tone).toBe("error");
    expect(p.modal).toEqual({
      kind: "limit_blocked",
      title: "Requests are being rejected",
      body: "demo sent 50,001 requests today, 10× its daily limit. Routy is now returning 429 errors to your app until 5:30 am IST. Upgrade to Pro to lift the limit.",
    });
    expect(p.banner).toEqual({ tone: "red", text: "Routy is rejecting requests for demo until 5:30 am IST (10× its daily limit).", cta: "Upgrade now" });
    expect(plan({ state: "blocked", dismissed: { limit_warning: false, limit_exceeded: false, limit_blocked: true } }).modal).toBeNull();
  });

  it("keys toasts per user, project, day and state", () => {
    expect(toastKey("u1", { project_id: "p1", day: "2026-12-28" }, "exceeded")).toBe("routy:toast:u1:p1:2026-12-28:exceeded");
  });
});

describe("dismissible days", async () => {
  const { isDismissibleDay } = await import("@/server/dismissals");
  const now = new Date("2026-12-27T23:59:00Z");
  it("accepts today, yesterday and tomorrow (UTC), nothing else", () => {
    expect(isDismissibleDay("2026-12-27", now)).toBe(true);
    expect(isDismissibleDay("2026-12-26", now)).toBe(true);
    expect(isDismissibleDay("2026-12-28", now)).toBe(true);
    for (const bad of ["2026-12-25", "2026-12-29", "2026-02-30", "27-12-2026", ""]) expect(isDismissibleDay(bad, now)).toBe(false);
  });
});

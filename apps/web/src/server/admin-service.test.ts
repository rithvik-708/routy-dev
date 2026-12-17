import { describe, expect, it, vi } from "vitest";
import { extendedTrialEnd, parseDailyLimit, trialEndFromDate } from "./admin-service";

describe("admin trial and limit inputs (2.5.11)", () => {
  const now = new Date("2026-12-20T10:00:00Z");

  it("+7/+14 count from the current trial end, or from now once it has passed", () => {
    expect(extendedTrialEnd(new Date("2026-12-25T00:00:00Z"), 7, now).toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(extendedTrialEnd(new Date("2026-12-01T00:00:00Z"), 14, now).toISOString()).toBe("2027-01-03T10:00:00.000Z");
    expect(extendedTrialEnd(null, 7, now).toISOString()).toBe("2026-12-27T10:00:00.000Z");
  });

  it("a date runs to the end of that day in IST; past dates are allowed", () => {
    expect(trialEndFromDate("2026-12-31").toISOString()).toBe("2026-12-31T18:29:59.000Z");
    expect(trialEndFromDate("2020-01-01").getTime()).toBeLessThan(Date.now());
    for (const bad of ["", "2026-02-31", "31-12-2026", "2026-13-01", "tomorrow"]) expect(() => trialEndFromDate(bad)).toThrow("Pick a date.");
  });

  it("blank limit = plan default; otherwise a whole number above 0", () => {
    expect(parseDailyLimit("")).toBeNull();
    expect(parseDailyLimit("  ")).toBeNull();
    expect(parseDailyLimit("3")).toBe(3);
    expect(parseDailyLimit("5,000")).toBe(5000);
    for (const bad of ["0", "-1", "1.5", "abc", "99999999999"]) expect(() => parseDailyLimit(bad)).toThrow(/whole number above 0/);
  });
});

describe("admin actions refuse non-admins", () => {
  it("never reaches the database", async () => {
    vi.resetModules();
    vi.doMock("next/cache", () => ({ revalidatePath: vi.fn() }));
    vi.doMock("@/server/access", () => ({
      getSessionUser: async () => ({ id: "00000000-0000-4000-8000-000000000001", email: "someone@test.routy.dev", name: null }),
      isAdminEmail: () => false,
    }));
    const getDb = vi.fn(() => {
      throw new Error("database reached");
    });
    vi.doMock("@/db/client", () => ({ getDb }));
    const a = await import("@/app/(app)/admin/actions");
    const org = "00000000-0000-4000-8000-000000000002";
    for (const r of [
      await a.setOrgPlanAction({ orgId: org, plan: "pro" }),
      await a.setTrialEndAction({ orgId: org, date: "2020-01-01" }),
      await a.setDailyLimitAction({ projectId: org, limit: "3" }),
      await a.createInviteAction({ note: "x" }),
    ])
      expect(r).toEqual({ ok: false, error: "Not found." });
    expect(getDb).not.toHaveBeenCalled();
    vi.doUnmock("@/server/access");
    vi.doUnmock("@/db/client");
    vi.doUnmock("next/cache");
  });
});

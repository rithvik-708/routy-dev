import { describe, expect, it } from "vitest";
import { formatBucketIST, formatDayTime, formatPct, formatTimeIST } from "./format";
import { monthlySavingUsd, proxiedLine, savingsCta, unanalysedLine } from "./overview";
import { needsProductionConfirm, parseSpendCap, routingAvailability, routingPaused } from "./routing";

describe("IST formatting", () => {
  it("shows times in Asia/Kolkata with a lowercase am/pm", () => {
    expect(formatTimeIST("2026-12-27T09:02:13Z")).toBe("2:32 pm");
    expect(formatTimeIST("2026-12-27T00:00:00Z")).toBe("5:30 am");
    expect(formatTimeIST("2026-12-27T18:45:00Z")).toBe("12:15 am");
  });
  it("labels chart buckets", () => {
    expect(formatBucketIST("2026-12-21T00:00:00Z", "day")).toBe("21 Dec");
    expect(formatBucketIST("2026-12-21T19:00:00Z", "hour")).toBe("22 Dec, 12:30 am");
    expect(formatDayTime("2026-12-27T09:02:13Z")).toBe("27 Dec, 2:32 pm");
  });
  it("formats fractions as percentages", () => {
    expect(formatPct(0)).toBe("0%");
    expect(formatPct(0.006)).toBe("0.6%");
    expect(formatPct(0.38)).toBe("38%");
    expect(formatPct(1)).toBe("100%");
  });
});

describe("overview rules (2.5.3)", () => {
  it("scales the estimate to a month", () => {
    expect(monthlySavingUsd(10, "7d")).toBeCloseTo(42.857, 3);
    expect(monthlySavingUsd(10, "24h")).toBe(300);
    expect(monthlySavingUsd(10, "30d")).toBe(10);
  });
  it("picks the call to action by plan and capability", () => {
    expect(savingsCta("free", ["shadow", "passthrough", "auto"], "demo")).toEqual({ text: "Upgrade to turn routing on", href: "/billing" });
    expect(savingsCta("pro", ["shadow", "passthrough"], "demo")).toEqual({ text: "Routing goes live soon. We'll tell you.", href: null });
    expect(savingsCta("pro", null, "demo").href).toBeNull();
    expect(savingsCta("enterprise", ["auto"], "demo")).toEqual({ text: "Try routing in staging", href: "/p/demo/routing?env=staging" });
  });
  it("says today and yesterday for the 24h window", () => {
    expect(unanalysedLine("321", "₹96", "24h")).toBe("321 requests went over your daily limit today and yesterday and weren't analysed (₹96 spend counted).");
    expect(unanalysedLine("321", "₹96", "7d")).toBe("321 requests went over your daily limit and weren't analysed (₹96 spend counted).");
    expect(proxiedLine("214")).toBe("214 other API calls (embeddings, files, audio…) passed through without analysis.");
  });
});

describe("routing rules (2.5.6, C8)", () => {
  it("disables Routing on Free and without the auto capability", () => {
    expect(routingAvailability("free", ["auto"])).toEqual({ enabled: false, reason: "upgrade" });
    expect(routingAvailability("pro", ["shadow", "passthrough"])).toEqual({ enabled: false, reason: "coming_soon" });
    expect(routingAvailability("pro", null)).toEqual({ enabled: false, reason: "coming_soon" });
    expect(routingAvailability("pro", ["shadow", "auto"])).toEqual({ enabled: true });
  });
  it("marks routing paused for a Free org on auto", () => {
    expect(routingPaused("free", "auto")).toBe(true);
    expect(routingPaused("pro", "auto")).toBe(false);
    expect(routingPaused("free", "shadow")).toBe(false);
  });
  it("confirms only production switching to routing", () => {
    expect(needsProductionConfirm("production", "shadow", "auto")).toBe(true);
    expect(needsProductionConfirm("production", "auto", "auto")).toBe(false);
    expect(needsProductionConfirm("staging", "shadow", "auto")).toBe(false);
  });
  it("parses the spend cap", () => {
    expect(parseSpendCap("")).toEqual({ ok: true, value: null });
    expect(parseSpendCap(" 25 ")).toEqual({ ok: true, value: 25 });
    expect(parseSpendCap("$12.50")).toEqual({ ok: true, value: 12.5 });
    for (const bad of ["0", "-1", "1.234", "abc", "1e3"]) expect(parseSpendCap(bad).ok).toBe(false);
  });
});

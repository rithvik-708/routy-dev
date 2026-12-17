import { describe, expect, it } from "vitest";
import { FOUNDING_NOTE, PLAN_CARDS, formatInr } from "./plans-copy";
import { sectionHref } from "@/components/layout/SectionLink";

describe("plan cards (C8, 2.10.1)", () => {
  it("shows the C8 prices", () => {
    expect(PLAN_CARDS.map((p) => [p.id, p.price])).toEqual([
      ["free", "₹0"],
      ["pro", "₹14,999"],
      ["enterprise", "Custom"],
    ]);
    expect(formatInr(9999)).toBe("₹9,999");
  });

  it("lists exactly the 2.10.1 features", () => {
    const pro = PLAN_CARDS.find((p) => p.id === "pro")!;
    const free = PLAN_CARDS.find((p) => p.id === "free")!;
    expect(pro.features.join(" · ")).toBe(
      "Routing turned on (when available) · 3 projects · 90 days of request history · no daily request limit · team seats (coming soon) · a direct support channel with the founders",
    );
    expect(free.features.join(" · ")).toBe(
      "1 project · 5,000 requests a day (requests over it still go through, unanalysed) · spend and latency analytics · savings estimate · 7 days of history",
    );
  });

  it("sends Start free to /login and carries the founding note", () => {
    for (const p of PLAN_CARDS.filter((c) => c.cta.label === "Start free")) expect(p.cta.href).toBe("/login");
    expect(FOUNDING_NOTE).toBe("Founding price ₹9,999/month for life, for our first 5 startups, by invitation.");
  });
});

describe("section anchors", () => {
  it("stay in-page on the landing and point back to it elsewhere", () => {
    expect(sectionHref("#pricing", "/")).toBe("#pricing");
    expect(sectionHref("#pricing", "/legal/terms")).toBe("/#pricing");
    expect(sectionHref("/pricing", "/legal/terms")).toBe("/pricing");
  });
});

import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import { describe, expect, it, vi } from "vitest";
import config from "../../next.config";
import { LEGAL_DETAILS, LEGAL_PAGES, REFUND_POLICY } from "../../content/legal";
import { checkLegalForBuild, isUnfilled, pageStrings, splitLegalText, unfilledLegalDetails, unknownTokens } from "./legal";

const FILLED = {
  OPERATOR_NAME: "Example Operator",
  ADDRESS: "1 Example Road",
  PHONE: "+91 00000 00000",
  SUPPORT_EMAIL: "support@example.com",
  GRIEVANCE_OFFICER: "Example Person",
};

describe("legal placeholders (spec 2.13)", () => {
  it("uses exactly the five spec placeholders, none invented", () => {
    expect(Object.keys(LEGAL_DETAILS)).toEqual(["OPERATOR_NAME", "ADDRESS", "PHONE", "SUPPORT_EMAIL", "GRIEVANCE_OFFICER"]);
    expect(unknownTokens()).toEqual([]);
  });

  it("detects unfilled values", () => {
    expect(isUnfilled("{{PHONE}}")).toBe(true);
    expect(isUnfilled("  ")).toBe(true);
    expect(isUnfilled("Call {{X}} now")).toBe(true);
    expect(isUnfilled("+91 00000 00000")).toBe(false);
    expect(unfilledLegalDetails(FILLED)).toEqual([]);
    expect(unfilledLegalDetails({ ...FILLED, PHONE: "{{PHONE}}" })).toEqual(["PHONE"]);
  });

  it("splits text into plain parts and details, null while unfilled", () => {
    expect(splitLegalText("Write to {{SUPPORT_EMAIL}}.", { ...FILLED, SUPPORT_EMAIL: "{{SUPPORT_EMAIL}}" })).toEqual([
      { kind: "text", text: "Write to " },
      { kind: "detail", name: "SUPPORT_EMAIL", value: null },
      { kind: "text", text: "." },
    ]);
    expect(splitLegalText("{{OPERATOR_NAME}}", FILLED)).toEqual([{ kind: "detail", name: "OPERATOR_NAME", value: "Example Operator" }]);
  });

  it("fails a deploy build while a placeholder is left, naming it", () => {
    const warn = vi.fn();
    expect(() => checkLegalForBuild({ ROUTY_REQUIRE_LEGAL: "1" }, { ...FILLED, ADDRESS: "{{ADDRESS}}" }, warn)).toThrow(
      /unfilled legal details: ADDRESS/,
    );
    expect(() => checkLegalForBuild({ ROUTY_REQUIRE_LEGAL: "1" }, FILLED, warn)).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it("only warns on builds without the flag (CI, previews)", () => {
    const warn = vi.fn();
    expect(() => checkLegalForBuild({}, { ...FILLED, PHONE: "" }, warn)).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("PHONE"));
  });

  it("is wired into next.config for the production build phase", () => {
    const before = process.env.ROUTY_REQUIRE_LEGAL;
    process.env.ROUTY_REQUIRE_LEGAL = "1";
    try {
      // The committed content still has placeholders until the Emperor fills them.
      if (unfilledLegalDetails().length > 0) expect(() => config(PHASE_PRODUCTION_BUILD)).toThrow(/unfilled legal details/);
      expect(() => config(PHASE_DEVELOPMENT_SERVER)).not.toThrow();
    } finally {
      if (before === undefined) delete process.env.ROUTY_REQUIRE_LEGAL;
      else process.env.ROUTY_REQUIRE_LEGAL = before;
    }
  });

  it("ships the spec's refund wording verbatim", () => {
    expect(REFUND_POLICY).toBe(
      "Cancel any time from the billing page. Pro stays on until the end of the month you paid for. If you ask within 7 days of a charge, we refund that charge in full.",
    );
    expect(pageStrings(LEGAL_PAGES.refunds)).toContain(REFUND_POLICY);
  });

  it("covers the spec's sub-processors and founding terms", () => {
    const privacy = pageStrings(LEGAL_PAGES.privacy).join("\n");
    for (const name of ["Google Cloud", "Supabase", "Razorpay", "Resend", "Mumbai", "Digital Personal Data Protection Act, 2023"])
      expect(privacy).toContain(name);
    expect(pageStrings(LEGAL_PAGES.terms).join("\n")).toContain(
      "for life while the subscription stays active; ends if you cancel or if payment stays failed after the 7-day grace period",
    );
  });
});

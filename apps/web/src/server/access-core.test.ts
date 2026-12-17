import { describe, expect, it } from "vitest";
import { isAdminEmail } from "./access-core";
import { defaultOrgName } from "./account";

describe("isAdminEmail", () => {
  const list = " Founder@Routy.dev, ops@routy.dev ,,";
  it("matches case-insensitively, ignoring spaces", () => {
    expect(isAdminEmail("founder@routy.dev", list)).toBe(true);
    expect(isAdminEmail(" OPS@routy.dev ", list)).toBe(true);
  });
  it("rejects others, empty entries and an unset list", () => {
    expect(isAdminEmail("someone@routy.dev", list)).toBe(false);
    expect(isAdminEmail("", list)).toBe(false);
    expect(isAdminEmail("founder@routy.dev", undefined)).toBe(false);
    expect(isAdminEmail("founder@routy.dev", "")).toBe(false);
  });
});

describe("defaultOrgName", () => {
  it("uses the first name", () => {
    expect(defaultOrgName({ email: "a@b.co", name: "Asha Rao" })).toBe("Asha's team");
  });
  it("falls back to the email's local part", () => {
    expect(defaultOrgName({ email: "asha.rao@b.co", name: null })).toBe("asha.rao");
    expect(defaultOrgName({ email: "asha@b.co", name: "   " })).toBe("asha");
  });
  it("stays within 80 characters", () => {
    expect(Array.from(defaultOrgName({ email: "a@b.co", name: "x".repeat(200) })).length).toBe(80);
  });
});

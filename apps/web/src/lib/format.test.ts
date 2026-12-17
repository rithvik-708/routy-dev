import { describe, expect, it } from "vitest";
import { formatCount, formatMoney, parseUsdInr } from "./format";

describe("format", () => {
  it("shows rupees with Indian grouping", () => {
    expect(formatMoney(3.412, 88)).toBe("₹300");
    expect(formatMoney(1234.5, 88)).toBe("₹1,08,636");
    expect(formatMoney(0.012, 88)).toBe("₹1.06");
    expect(formatMoney(0, 88)).toBe("₹0.00");
  });
  it("falls back to dollars without a rate", () => {
    expect(formatMoney(3.412, null)).toBe("$3.41");
  });
  it("groups counts the Indian way", () => {
    expect(formatCount(5321)).toBe("5,321");
    expect(formatCount(1234567)).toBe("12,34,567");
  });
  it("parses the rate", () => {
    expect(parseUsdInr("88.0")).toBe(88);
    expect(parseUsdInr(undefined)).toBeNull();
    expect(parseUsdInr("abc")).toBeNull();
    expect(parseUsdInr("0")).toBeNull();
  });
});

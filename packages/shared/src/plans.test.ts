import { describe, expect, it } from "vitest";
import { contractSection, tableRows } from "./contract-tables";
import {
  FOUNDING_CAP,
  HARD_BLOCK_MULTIPLIER,
  PLANS,
  PRICES_INR,
  PRICES_PAISE,
  TRIAL_DAYS,
  canCreateProject,
  dailyLimitFor,
  projectLimit,
  retentionDays,
} from "./plans";

const c8 = contractSection("C8. Plans and limits");
const rows = tableRows(c8);
const row = (label: string) => {
  const r = rows.find((x) => x[0]!.startsWith(label));
  if (!r) throw new Error(`C8 row not found: ${label}`);
  return r.slice(1);
};
const num = (cell: string) => Number(cell.replace(/[^0-9]/g, ""));

describe("plan rules = contract C8", () => {
  it("project limits", () => {
    const [free, pro, ent] = row("Projects");
    expect(projectLimit("free")).toBe(num(free!));
    expect(projectLimit("pro")).toBe(num(pro!));
    expect(ent).toBe("unlimited");
    expect(projectLimit("enterprise")).toBeNull();
  });

  it("default daily request limits", () => {
    const [free, pro, ent] = row("Daily request limit");
    expect(dailyLimitFor("free", null)).toBe(num(free!));
    expect(pro).toBe("none");
    expect(ent).toBe("none");
    expect(dailyLimitFor("pro", null)).toBeNull();
    expect(dailyLimitFor("enterprise", null)).toBeNull();
  });

  it("hard block multiple", () => {
    expect(row("Hard block at")[0]).toContain(`${HARD_BLOCK_MULTIPLIER} × limit`);
  });

  it("telemetry history", () => {
    const cells = row("Telemetry history");
    expect(PLANS.map((p) => retentionDays(p))).toEqual(cells.map(num));
  });

  it("prices", () => {
    const [free, pro] = row("Price");
    expect(num(free!)).toBe(PRICES_INR.free);
    expect(pro).toContain(`₹${PRICES_INR.pro.toLocaleString("en-IN")}/month (list)`);
    expect(pro).toContain(`₹${PRICES_INR.founding.toLocaleString("en-IN")}/month founding`);
    expect(pro).toContain(`max ${FOUNDING_CAP} orgs ever`);
    expect(PRICES_PAISE).toEqual({ pro: PRICES_INR.pro * 100, founding: PRICES_INR.founding * 100 });
  });

  it("trial length", () => {
    expect(row("Trial")[0]).toContain(`${TRIAL_DAYS} days of Pro`);
  });
});

describe("helpers", () => {
  it("an admin override beats the plan default, on any plan", () => {
    expect(dailyLimitFor("free", 3)).toBe(3);
    expect(dailyLimitFor("pro", 1000)).toBe(1000);
  });

  it("counts projects against the plan", () => {
    expect(canCreateProject("free", 0)).toBe(true);
    expect(canCreateProject("free", 1)).toBe(false);
    expect(canCreateProject("pro", 2)).toBe(true);
    expect(canCreateProject("pro", 3)).toBe(false);
    expect(canCreateProject("enterprise", 500)).toBe(true);
  });
});

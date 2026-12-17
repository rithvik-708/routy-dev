import { describe, expect, it } from "vitest";
import { controlPayloadSchema } from "./notify";
import { createRateLimit } from "./rate-limit";
import { slugify } from "./projects-service";

const ORG = "0f3a2b1c-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const PROJECT = "7d1b6c52-3a4e-4b8f-9c2d-1e0f5a6b7c8d";

describe("C13 payloads", () => {
  it("accepts every change type", () => {
    for (const type of ["api_key_created", "environment_updated", "credential_changed", "project_updated", "project_deleted"]) {
      expect(controlPayloadSchema.safeParse({ v: 1, type, org_id: ORG, project_id: PROJECT }).success).toBe(true);
    }
    expect(controlPayloadSchema.safeParse({ v: 1, type: "plan_changed", org_id: ORG }).success).toBe(true);
    expect(
      controlPayloadSchema.safeParse({ v: 1, type: "api_key_revoked", org_id: ORG, project_id: PROJECT, key_hash: "a".repeat(64) }).success,
    ).toBe(true);
  });
  it("rejects a revoke without key_hash, unknown types and bad ids", () => {
    expect(controlPayloadSchema.safeParse({ v: 1, type: "api_key_revoked", org_id: ORG, project_id: PROJECT }).success).toBe(false);
    expect(controlPayloadSchema.safeParse({ v: 1, type: "something", org_id: ORG, project_id: PROJECT }).success).toBe(false);
    expect(controlPayloadSchema.safeParse({ v: 1, type: "project_updated", org_id: "x", project_id: PROJECT }).success).toBe(false);
  });
});

describe("slugify (2.5.1)", () => {
  it.each([
    ["my-app", "my-app"],
    ["My App!", "my-app"],
    ["  Crème Brûlée  API ", "creme-brulee-api"],
    ["---", "project"],
    ["日本語", "project"],
    ["a".repeat(60), "a".repeat(40)],
    [`${"a".repeat(39)} b`, "a".repeat(39)],
  ])("%j → %j", (name, slug) => {
    expect(slugify(name)).toBe(slug);
    expect(slug).toMatch(/^[a-z0-9][a-z0-9-]{0,39}$/);
  });
});

describe("rate limit", () => {
  it("allows max hits per window, then resets", () => {
    let t = 0;
    const rl = createRateLimit(2, 1000, () => t);
    expect([rl.hit("u"), rl.hit("u"), rl.hit("u")]).toEqual([true, true, false]);
    expect(rl.hit("other")).toBe(true);
    t = 1000;
    expect(rl.hit("u")).toBe(true);
  });
});

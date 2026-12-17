import { describe, expect, it } from "vitest";
import {
  API_KEY_RE,
  BASE62,
  CLI_TOKEN_RE,
  DEVICE_CODE_RE,
  INVITE_CODE_RE,
  USER_CODE_RE,
  displayPrefix,
  environmentOfApiKey,
  generateApiKey,
  generateCliToken,
  generateDeviceCode,
  generateInviteCode,
  generateUserCode,
  randomString,
  sha256Hex,
} from "./keys";

// Contract C5 test vectors: both sides use these exact values.
const VECTOR_KEY = "rty_dev_Ab3xQ9mZ7kLp2RtV8nWc4YhJ6sDf1GuE";
const VECTOR_KEY_SHA = "c6a643c2bd3b2c3b2c4d7edac6e6fa932fbce766504c8f468492ea34b237b4a9";
const VECTOR_CLI = "rty_cli_Zx8Kq2Lm5Nv7Bc1Df4Gh6Jk9Pr3St0WyAeIoUuEa";
const VECTOR_CLI_SHA = "3075fe1c771a8de9c10e7d0fbff9cc5f34245e8d4c0eb7750d3e0a9f3bd51551";

describe("C5 vectors", () => {
  it("hashes the Routy key vector", () => {
    expect(VECTOR_KEY).toHaveLength(40);
    expect(API_KEY_RE.test(VECTOR_KEY)).toBe(true);
    expect(sha256Hex(VECTOR_KEY)).toBe(VECTOR_KEY_SHA);
  });

  it("derives the display prefix", () => {
    expect(displayPrefix(VECTOR_KEY)).toBe("rty_dev_Ab3x");
  });

  it("hashes the CLI token vector", () => {
    expect(VECTOR_CLI).toHaveLength(48);
    expect(CLI_TOKEN_RE.test(VECTOR_CLI)).toBe(true);
    expect(sha256Hex(VECTOR_CLI)).toBe(VECTOR_CLI_SHA);
  });
});

describe("key regex edge cases", () => {
  it.each([
    ["rty_prod_" + "a".repeat(32), true],
    ["rty_stg_" + "Z".repeat(32), true],
    ["rty_dev_" + "0".repeat(32), true],
    ["rty_dev_" + "a".repeat(31), false],
    ["rty_dev_" + "a".repeat(33), false],
    ["rty_test_" + "a".repeat(32), false],
    ["RTY_dev_" + "a".repeat(32), false],
    ["rty_dev_" + "a".repeat(31) + "-", false],
    [" rty_dev_" + "a".repeat(32), false],
    ["rty_dev_" + "a".repeat(32) + "\n", false],
    ["rty_cli_" + "a".repeat(32), false],
  ])("%j → %s", (key, ok) => {
    expect(API_KEY_RE.test(key)).toBe(ok);
  });

  it("reads the environment from the prefix", () => {
    expect(environmentOfApiKey("rty_prod_" + "a".repeat(32))).toBe("production");
    expect(environmentOfApiKey("rty_stg_" + "a".repeat(32))).toBe("staging");
    expect(environmentOfApiKey(VECTOR_KEY)).toBe("development");
    expect(environmentOfApiKey("sk-test")).toBeNull();
  });

  it("refuses a display prefix for a non-key", () => {
    expect(() => displayPrefix("sk-not-a-routy-key")).toThrow();
  });
});

describe("generators", () => {
  it("produce the C5 formats", () => {
    for (const env of ["production", "staging", "development"] as const) {
      const key = generateApiKey(env);
      expect(API_KEY_RE.test(key)).toBe(true);
      expect(environmentOfApiKey(key)).toBe(env);
    }
    expect(generateApiKey("production")).toHaveLength(41);
    expect(generateApiKey("development")).toHaveLength(40);
    expect(CLI_TOKEN_RE.test(generateCliToken())).toBe(true);
    expect(DEVICE_CODE_RE.test(generateDeviceCode())).toBe(true);
    expect(USER_CODE_RE.test(generateUserCode())).toBe(true);
    expect(INVITE_CODE_RE.test(generateInviteCode())).toBe(true);
  });

  it("don't repeat", () => {
    const keys = new Set(Array.from({ length: 1000 }, () => generateApiKey("development")));
    expect(keys.size).toBe(1000);
  });

  it("use every base62 character roughly uniformly", () => {
    const sample = randomString(BASE62, 62 * 2000);
    const counts = new Map<string, number>();
    for (const c of sample) counts.set(c, (counts.get(c) ?? 0) + 1);
    expect(counts.size).toBe(62);
    // Expected 2000 each; a biased modulo (no rejection) would skew the first 8 characters ~3%.
    for (const n of counts.values()) expect(Math.abs(n - 2000)).toBeLessThan(300);
  });
});

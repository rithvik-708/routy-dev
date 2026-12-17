import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it.each([
    ["/projects", "/projects"],
    ["/p/demo?env=staging", "/p/demo?env=staging"],
    ["/device?code=ABCD-EFGH", "/device?code=ABCD-EFGH"],
    ["/p/demo#keys", "/p/demo#keys"],
    // Percent-encoded CR/LF stay encoded: harmless in a Location header.
    ["/%0d%0aSet-Cookie:x", "/%0d%0aSet-Cookie:x"],
  ])("keeps %s", (input, out) => expect(safeNextPath(input)).toBe(out));

  it.each([
    null,
    undefined,
    "",
    "projects",
    "https://evil.example/x",
    "//evil.example/x",
    "/\\evil.example",
    "/\tevil",
    "/ok\nevil",
    "javascript:alert(1)",
    "/login?next=/projects",
    "/auth/callback?code=x",
    `/${"a".repeat(3000)}`,
  ])("rejects %j", (input) => expect(safeNextPath(input)).toBeNull());
});

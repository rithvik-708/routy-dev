import { describe, expect, it } from "vitest";
import { code, contractSection, tableRows } from "./contract-tables";
import {
  PRESETS,
  PROVIDER_IDS,
  buildVerifyRequest,
  isValidCustomSlug,
  providerDisplayName,
} from "./presets";

const c7 = tableRows(contractSection("C7. Provider presets"));

describe("presets = contract C7", () => {
  it("has one preset per C7 row, same ids, in the same order", () => {
    expect(c7.map((r) => code(r[0]!))).toEqual([...PROVIDER_IDS]);
    expect(PRESETS.map((p) => p.id)).toEqual([...PROVIDER_IDS]);
  });

  it.each(c7.map((r) => [code(r[0]!)!, r] as const))("%s matches its row", (id, row) => {
    const [, kindCell, baseCell, maxCell, verifyCell] = row as unknown as string[];
    const p = PRESETS.find((x) => x.id === id)!;

    // Upstream kind
    if (kindCell!.startsWith("anthropic")) expect(p.kind).toBe("anthropic");
    else if (kindCell!.startsWith("NVIDIA NIM")) expect(p.kind).toBe("nvidia-nim");
    else expect(p.kind).toBe("openai-compatible");

    // Base URL
    expect(p.baseUrl).toBe(id === "custom" ? null : code(baseCell!));

    // Max-tokens field
    if (maxCell!.includes("native")) expect(p.maxTokensField).toBeNull();
    else expect(p.maxTokensField).toBe(code(maxCell!));

    // Verify call
    if (verifyCell!.startsWith("none")) {
      expect(p.verify).toBeNull();
    } else {
      expect(p.verify?.path).toBe(verifyCell!.includes("{base}/key") ? "/key" : "/models");
      expect(p.verify?.auth).toBe(verifyCell!.includes("x-api-key") ? "x-api-key" : "bearer");
      if (verifyCell!.includes("anthropic-version")) {
        expect(p.verify?.headers).toEqual({ "anthropic-version": "2023-06-01" });
      }
    }
  });

  it("uses the C11.5 display names", () => {
    expect(PRESETS.filter((p) => p.id !== "custom").map((p) => p.displayName)).toEqual([
      "OpenAI",
      "Anthropic",
      "Google",
      "Groq",
      "DeepInfra",
      "Together",
      "OpenRouter",
      "NVIDIA NIM",
    ]);
    expect(providerDisplayName("custom", "fake")).toBe("fake");
  });
});

describe("buildVerifyRequest", () => {
  it("bearer /models for OpenAI, with a trimmed key", () => {
    expect(buildVerifyRequest("openai", " sk-abc ")).toEqual({
      url: "https://api.openai.com/v1/models",
      headers: { authorization: "Bearer sk-abc" },
    });
  });
  it("x-api-key + version for Anthropic", () => {
    expect(buildVerifyRequest("anthropic", "sk-ant-x")).toEqual({
      url: "https://api.anthropic.com/v1/models",
      headers: { "x-api-key": "sk-ant-x", "anthropic-version": "2023-06-01" },
    });
  });
  it("key-info endpoint for OpenRouter", () => {
    expect(buildVerifyRequest("openrouter", "k")?.url).toBe("https://openrouter.ai/api/v1/key");
  });
  it("nothing for NVIDIA NIM", () => {
    expect(buildVerifyRequest("nvidia-nim", "nvapi-x")).toBeNull();
  });
  it("custom base URL, trailing slash tolerated", () => {
    expect(buildVerifyRequest("custom", "k", "https://llm.example.com/v1/")?.url).toBe(
      "https://llm.example.com/v1/models",
    );
    expect(() => buildVerifyRequest("custom", "k")).toThrow();
  });
});

describe("custom slugs", () => {
  it.each([
    ["fake", true],
    ["my-llm", true],
    ["a", false],
    ["-abc", false],
    ["Abc", false],
    ["a".repeat(30), true],
    ["a".repeat(31), false],
    ["openai", false],
    ["nvidia-nim", false],
  ])("%j → %s", (slug, ok) => {
    expect(isValidCustomSlug(slug)).toBe(ok);
  });
});

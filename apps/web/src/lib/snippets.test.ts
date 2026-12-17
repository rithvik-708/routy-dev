import { describe, expect, it } from "vitest";
import { agentPrompt, keySnippets, pickSnippetModel } from "./snippets";

const CATALOGUE = [
  { id: "gpt-4o", provider: "openai" },
  { id: "claude-sonnet-4-5", provider: "anthropic" },
  { id: "llama-3.3-70b-versatile", provider: "groq" },
];

describe("snippets", () => {
  it("uses the spec's agent prompt", () => {
    expect(agentPrompt("https://app.routy.test")).toBe(
      "Set up Routy in this repository. Follow https://app.routy.test/agent-setup.md exactly. Don't change model names, prompts or application logic, and never print or paste any API key.",
    );
  });

  it("picks the first catalogue model of a configured preset provider", () => {
    expect(pickSnippetModel(CATALOGUE, [{ provider: "groq", slug: "groq" }])).toEqual({ model: "llama-3.3-70b-versatile" });
    expect(pickSnippetModel(CATALOGUE, [{ provider: "anthropic", slug: "anthropic" }, { provider: "openai", slug: "openai" }])).toEqual({ model: "gpt-4o" });
  });

  it("uses {slug}/<model-name> with a note for custom-only projects", () => {
    expect(pickSnippetModel(CATALOGUE, [{ provider: "custom", slug: "fake" }])).toEqual({
      model: "fake/<model-name>",
      note: "Replace <model-name> with a model your provider serves.",
    });
  });

  it("falls back when nothing is configured or the catalogue is unavailable", () => {
    expect(pickSnippetModel(CATALOGUE, [])).toEqual({ model: "gpt-4o" });
    expect(pickSnippetModel(null, [])).toEqual({ model: "gpt-4o-mini" });
  });

  it("builds the env files and examples (2.5.5, C11.1)", () => {
    const s = keySnippets({ apiOrigin: "https://api.routy.test/", key: "rty_dev_x", model: "gpt-4o" });
    expect(s.envOpenai).toBe("OPENAI_BASE_URL=https://api.routy.test/v1\nOPENAI_API_KEY=rty_dev_x");
    expect(s.envAnthropic).toBe("ANTHROPIC_BASE_URL=https://api.routy.test\nANTHROPIC_API_KEY=rty_dev_x");
    expect(s.curl).toContain('-H "Authorization: Bearer rty_dev_x"');
    expect(s.curl).toContain("https://api.routy.test/v1/chat/completions");
    // The code examples read env vars: no key in code.
    expect(s.python).not.toContain("rty_");
    expect(s.node).not.toContain("rty_");
    expect(s.python.split("\n").length).toBeLessThanOrEqual(6);
    expect(s.node.split("\n").length).toBeLessThanOrEqual(6);
  });
});

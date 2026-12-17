/** Texts for the key modal and onboarding (2.5.5, 2.12.5). Pure, so they're unit-tested. */

export function agentPrompt(appOrigin: string): string {
  return `Set up Routy in this repository. Follow ${appOrigin}/agent-setup.md exactly. Don't change model names, prompts or application logic, and never print or paste any API key.`;
}

export interface ConfiguredProvider {
  provider: string;
  slug: string;
}

export interface SnippetModel {
  model: string;
  /** Shown under the curl snippet when the model is a placeholder. */
  note?: string;
}

/**
 * The curl example's model: the first catalogue model from this project's (preset) providers;
 * with only custom providers, "{slug}/<model-name>" and a note (2.5.5).
 */
export function pickSnippetModel(
  catalogue: { id: string; provider: string }[] | null,
  providers: ConfiguredProvider[],
): SnippetModel {
  const presets = new Set(providers.filter((p) => p.provider !== "custom").map((p) => p.provider));
  const fromCatalogue = catalogue?.find((m) => presets.has(m.provider));
  if (fromCatalogue) return { model: fromCatalogue.id };
  const custom = providers.find((p) => p.provider === "custom");
  if (custom) return { model: `${custom.slug}/<model-name>`, note: "Replace <model-name> with a model your provider serves." };
  return { model: catalogue?.[0]?.id ?? "gpt-4o-mini" };
}

export interface KeySnippets {
  envOpenai: string;
  envAnthropic: string;
  python: string;
  node: string;
  curl: string;
}

export function keySnippets({ apiOrigin, key, model }: { apiOrigin: string; key: string; model: string }): KeySnippets {
  const api = apiOrigin.replace(/\/+$/, "");
  return {
    envOpenai: `OPENAI_BASE_URL=${api}/v1\nOPENAI_API_KEY=${key}`,
    envAnthropic: `ANTHROPIC_BASE_URL=${api}\nANTHROPIC_API_KEY=${key}`,
    python: [
      "from openai import OpenAI",
      "",
      "client = OpenAI()  # reads OPENAI_BASE_URL and OPENAI_API_KEY",
      `reply = client.chat.completions.create(model="${model}", messages=[{"role": "user", "content": "Hello"}])`,
      "print(reply.choices[0].message.content)",
    ].join("\n"),
    node: [
      'import OpenAI from "openai";',
      "",
      "const client = new OpenAI(); // reads OPENAI_BASE_URL and OPENAI_API_KEY",
      `const reply = await client.chat.completions.create({ model: "${model}", messages: [{ role: "user", content: "Hello" }] });`,
      "console.log(reply.choices[0].message.content);",
    ].join("\n"),
    curl: [
      `curl ${api}/v1/chat/completions \\`,
      `  -H "Authorization: Bearer ${key}" \\`,
      '  -H "content-type: application/json" \\',
      `  -d '{"model":"${model}","messages":[{"role":"user","content":"Hello"}]}'`,
    ].join("\n"),
  };
}

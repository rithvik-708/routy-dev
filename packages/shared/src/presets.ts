/** Provider presets, contract C7. A change to a URL here is a contract change (C18). */

export const PROVIDER_IDS = [
  "openai",
  "anthropic",
  "google",
  "groq",
  "deepinfra",
  "together",
  "openrouter",
  "nvidia-nim",
  "custom",
] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export type PresetId = Exclude<ProviderId, "custom">;

export type UpstreamKind = "openai-compatible" | "anthropic" | "nvidia-nim";
export type MaxTokensField = "max_tokens" | "max_completion_tokens";

export interface VerifySpec {
  /** Path appended to the base URL. */
  path: "/models" | "/key";
  auth: "bearer" | "x-api-key";
  headers?: Record<string, string>;
}

export interface ProviderPreset {
  id: ProviderId;
  /** Name used in messages (C11.5 `{Provider}`); custom uses its slug instead. */
  displayName: string;
  /** Label in the "Add provider" select (dashboard 2.5.4), in this order. */
  selectLabel: string;
  kind: UpstreamKind;
  /** null for custom (user-given). */
  baseUrl: string | null;
  /** null = the native Anthropic API's own `max_tokens`. Custom defaults to `max_tokens`. */
  maxTokensField: MaxTokensField | null;
  /** null = can't be checked with a key: saved as "Not verified" without a call. */
  verify: VerifySpec | null;
}

const bearerModels: VerifySpec = { path: "/models", auth: "bearer" };

export const PRESETS: readonly ProviderPreset[] = [
  {
    id: "openai",
    displayName: "OpenAI",
    selectLabel: "OpenAI",
    kind: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    maxTokensField: "max_completion_tokens",
    verify: bearerModels,
  },
  {
    id: "anthropic",
    displayName: "Anthropic",
    selectLabel: "Anthropic",
    kind: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    maxTokensField: null,
    verify: { path: "/models", auth: "x-api-key", headers: { "anthropic-version": "2023-06-01" } },
  },
  {
    id: "google",
    displayName: "Google",
    selectLabel: "Google Gemini",
    kind: "openai-compatible",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    maxTokensField: "max_tokens",
    verify: bearerModels,
  },
  {
    id: "groq",
    displayName: "Groq",
    selectLabel: "Groq",
    kind: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    maxTokensField: "max_tokens",
    verify: bearerModels,
  },
  {
    id: "deepinfra",
    displayName: "DeepInfra",
    selectLabel: "DeepInfra",
    kind: "openai-compatible",
    baseUrl: "https://api.deepinfra.com/v1/openai",
    maxTokensField: "max_tokens",
    verify: bearerModels,
  },
  {
    id: "together",
    displayName: "Together",
    selectLabel: "Together",
    kind: "openai-compatible",
    baseUrl: "https://api.together.xyz/v1",
    maxTokensField: "max_tokens",
    verify: bearerModels,
  },
  {
    id: "openrouter",
    displayName: "OpenRouter",
    selectLabel: "OpenRouter",
    kind: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    maxTokensField: "max_tokens",
    // Its /models is public, so it proves nothing; the key-info endpoint needs the key.
    verify: { path: "/key", auth: "bearer" },
  },
  {
    id: "nvidia-nim",
    displayName: "NVIDIA NIM",
    selectLabel: "NVIDIA NIM",
    kind: "nvidia-nim",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    maxTokensField: "max_tokens",
    verify: null,
  },
  {
    id: "custom",
    displayName: "Custom",
    selectLabel: "Custom OpenAI-compatible",
    kind: "openai-compatible",
    baseUrl: null,
    maxTokensField: "max_tokens",
    verify: bearerModels,
  },
];

export const CUSTOM_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,29}$/;

export function getPreset(id: ProviderId): ProviderPreset {
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) throw new Error(`unknown provider: ${id}`);
  return preset;
}

export function isProviderId(value: string): value is ProviderId {
  return (PROVIDER_IDS as readonly string[]).includes(value);
}

/** `{Provider}` in user-facing messages: the preset name, or the slug for custom. */
export function providerDisplayName(provider: ProviderId, slug: string): string {
  return provider === "custom" ? slug : getPreset(provider).displayName;
}

/** A custom slug may not shadow a preset id. */
export function isValidCustomSlug(slug: string): boolean {
  return CUSTOM_SLUG_RE.test(slug) && !(PROVIDER_IDS as readonly string[]).includes(slug);
}

/**
 * The verify request for a saved key (dashboard 2.5.4), or null when the preset can't be
 * verified. The caller must send it with `redirect: "manual"` (any 3xx is a failure),
 * a 10 s timeout, and, for custom, the pinned-lookup SSRF guard.
 */
export function buildVerifyRequest(
  provider: ProviderId,
  apiKey: string,
  customBaseUrl?: string,
): { url: string; headers: Record<string, string> } | null {
  const preset = getPreset(provider);
  if (!preset.verify) return null;
  const base = provider === "custom" ? customBaseUrl : preset.baseUrl;
  if (!base) throw new Error("custom providers need a base URL");
  const key = apiKey.trim();
  const auth: Record<string, string> =
    preset.verify.auth === "bearer" ? { authorization: `Bearer ${key}` } : { "x-api-key": key };
  return {
    url: `${base.replace(/\/+$/, "")}${preset.verify.path}`,
    headers: { ...auth, ...preset.verify.headers },
  };
}

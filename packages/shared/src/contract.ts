/**
 * Contract C12: the gateway's internal API responses, as zod schemas. Shared by the dashboard's
 * gateway client and the mock gateway's tests. Unknown extra fields are allowed (stripped); a
 * missing or mistyped field fails the parse, which the caller logs and turns into a fallback.
 */
import { z } from "zod";

/** The contract version this code was written against (C12 #1, C18). */
export const CONTRACT_VERSION = "1.0";

export function contractMajor(version: string): number | null {
  const m = /^(\d+)\.\d+$/.exec(version);
  return m ? Number(m[1]) : null;
}

/** True when the gateway speaks the same major version as this code. */
export function isCompatibleContract(version: string): boolean {
  return contractMajor(version) === contractMajor(CONTRACT_VERSION);
}

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, "lowercase uuid");
const time = z.iso.datetime(); // ISO-8601 UTC with Z
const day = z.iso.date();
const usd = z.number().nonnegative();
const count = z.number().int().nonnegative();
const fraction = z.number().min(0).max(1);
const ms = z.number().nonnegative().nullable();
const environmentName = z.enum(["production", "staging", "development"]);

export const limitStateSchema = z.enum(["ok", "warning", "exceeded", "blocked"]);
export type LimitState = z.infer<typeof limitStateSchema>;

export const gatewayErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

/** #1 GET /internal/v1/capabilities */
export const capabilitiesSchema = z.object({
  contract_version: z.string(),
  gateway_version: z.string(),
  modes: z.array(z.string()),
  providers: z.array(z.string()),
  features: z.object({ tags: z.boolean(), quality_checks: z.boolean() }),
});
export type Capabilities = z.infer<typeof capabilitiesSchema>;

/** #2 GET /internal/v1/catalogue */
export const catalogueSchema = z.object({
  models: z.array(
    z.object({
      id: z.string(),
      aliases: z.array(z.string()),
      provider: z.string(),
      display_name: z.string(),
      input_usd_per_mtok: usd.nullable(),
      output_usd_per_mtok: usd.nullable(),
      cached_input_usd_per_mtok: usd.nullable(),
      cache_write_usd_per_mtok: usd.nullable(),
      price_verified_at: day.nullable(),
      capabilities: z.object({ streaming: z.boolean(), tools: z.boolean(), json: z.boolean(), vision: z.boolean() }),
      routable: z.boolean(),
    }),
  ),
});
export type Catalogue = z.infer<typeof catalogueSchema>;

/** #3 GET /internal/v1/projects/{id}/usage?day= */
export const usageSchema = z.object({
  project_id: uuid,
  day,
  limit: count.nullable(),
  requests: count,
  analysed_requests: count,
  unanalysed_requests: count,
  blocked_requests: count,
  cost_usd: usd,
  input_tokens: count,
  output_tokens: count,
  state: limitStateSchema,
  warning_at: time.nullable(),
  exceeded_at: time.nullable(),
  blocked_at: time.nullable(),
  resets_at: time,
  by_environment: z.array(
    z.object({
      environment_id: uuid,
      environment: environmentName,
      requests: count,
      unanalysed_requests: count,
      cost_usd: usd,
    }),
  ),
});
export type Usage = z.infer<typeof usageSchema>;

/** #4 GET /internal/v1/projects/{id}/overview?window=&environment_id= */
export const overviewWindowSchema = z.enum(["24h", "7d", "30d"]);
export type OverviewWindow = z.infer<typeof overviewWindowSchema>;

export const overviewSchema = z.object({
  window: z.object({ from: time, to: time, bucket: z.enum(["hour", "day"]) }),
  totals: z.object({
    requests: count,
    errors: count,
    input_tokens: count,
    output_tokens: count,
    cached_input_tokens: count,
    cost_usd: usd,
    unpriced_requests: count,
    p50_latency_ms: ms,
    p95_latency_ms: ms,
  }),
  series: z.array(z.object({ t: time, requests: count, errors: count, cost_usd: usd })),
  by_model: z.array(
    z.object({
      model: z.string(),
      provider: z.string(),
      requests: count,
      input_tokens: count,
      output_tokens: count,
      cached_input_tokens: count,
      cost_usd: usd,
      priced: z.boolean(),
      p50_latency_ms: ms,
      error_rate: fraction,
    }),
  ),
  by_tag: z.array(z.object({ tag: z.string().nullable(), requests: count, cost_usd: usd })),
  shadow: z.object({
    decisions: count,
    would_switch: count,
    estimated_saving_usd: usd,
    estimated_saving_pct: fraction,
    basis: z.literal("estimate"),
    top_moves: z.array(
      z.object({ from: z.string(), to: z.string(), requests: count, estimated_saving_usd: usd }),
    ),
  }),
  routing: z.object({
    routed_requests: count,
    served_other_model: count,
    fallbacks: count,
    saving_usd: z.number(),
    basis: z.literal("measured"),
  }),
  unanalysed_requests: count,
  unanalysed_cost_usd: usd,
  proxied_requests: count,
});
export type Overview = z.infer<typeof overviewSchema>;

/** #5 GET /internal/v1/projects/{id}/requests */
export const requestItemSchema = z.object({
  request_id: z.string(),
  created_at: time,
  environment_id: uuid,
  environment: environmentName,
  api_key_id: uuid,
  requested_model: z.string(),
  served_model: z.string().nullable(),
  provider: z.string().nullable(),
  mode: z.enum(["fixed", "shadow", "routed", "passthrough"]),
  status: z.enum(["success", "error"]),
  http_status: z.number().int(),
  error_code: z.string().nullable(),
  streaming: z.boolean(),
  api_format: z.enum(["chat_completions", "responses", "messages"]),
  input_tokens: count.nullable(),
  output_tokens: count.nullable(),
  cached_input_tokens: count.nullable(),
  cost_usd: usd.nullable(),
  priced: z.boolean(),
  latency_ms: z.number().nonnegative(),
  ttft_ms: ms,
  tag: z.string().nullable(),
  shadow_model: z.string().nullable(),
  shadow_saving_usd: z.number().nullable(),
});
export const requestsSchema = z.object({ items: z.array(requestItemSchema), next_cursor: z.string().nullable() });
export type RequestItem = z.infer<typeof requestItemSchema>;
export type RequestsPage = z.infer<typeof requestsSchema>;

/** #6 GET /internal/v1/projects/{id}/keys-usage */
export const keysUsageSchema = z.object({
  keys: z.array(z.object({ key_id: uuid, last_used_at: time, requests_today: count })),
});
export type KeysUsage = z.infer<typeof keysUsageSchema>;

/** #7 DELETE /internal/v1/projects/{id}/data → 202 */
export const deleteDataSchema = z.object({ accepted: z.literal(true) });

/** #8 GET /internal/v1/admin/usage?day= */
export const adminUsageSchema = z.object({
  day,
  projects: z.array(
    z.object({
      project_id: uuid,
      requests: count,
      unanalysed_requests: count,
      blocked_requests: count,
      cost_usd: usd,
      state: limitStateSchema,
    }),
  ),
});
export type AdminUsage = z.infer<typeof adminUsageSchema>;

/** Effective state for a request count against a limit (C10), for fixtures and tests. */
export function limitStateFor(requests: number, limit: number | null): LimitState {
  if (limit === null || requests <= 0.8 * limit) return "ok";
  if (requests <= limit) return "warning";
  if (requests <= 10 * limit) return "exceeded";
  return "blocked";
}

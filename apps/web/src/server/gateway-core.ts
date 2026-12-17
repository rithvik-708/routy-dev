import {
  type AdminUsage,
  type Capabilities,
  type Catalogue,
  type KeysUsage,
  type Overview,
  type OverviewWindow,
  type RequestsPage,
  type Usage,
  adminUsageSchema,
  capabilitiesSchema,
  catalogueSchema,
  deleteDataSchema,
  isCompatibleContract,
  keysUsageSchema,
  overviewSchema,
  requestsSchema,
  usageSchema,
} from "@routy/shared";
import type { ZodType } from "zod";

/**
 * Client for the gateway's internal API (contract C12, spec 2.8). Never throws: every call
 * returns a result, and callers show "Usage data is temporarily unavailable" on failure.
 */
export type GatewayFailureReason =
  /** ROUTY_GATEWAY_INTERNAL_URL / ROUTY_INTERNAL_TOKEN not set. */
  | "not_configured"
  /** Network error, timeout or non-2xx status. */
  | "unavailable"
  /** The response didn't match the C12 schema (a missing or mistyped field). */
  | "contract"
  /** The gateway's contract_version major differs from ours. */
  | "mismatch";

export type GatewayResult<T> = { ok: true; data: T } | { ok: false; reason: GatewayFailureReason; status?: number };

export interface GatewayLogger {
  info(msg: string): void;
  error(msg: string): void;
}

export interface GatewayClientOptions {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  log?: GatewayLogger;
  now?: () => number;
}

export interface RequestsQuery {
  limit?: number;
  cursor?: string;
  environmentId?: string;
  model?: string;
  status?: "success" | "error";
  tag?: string;
}

const CAPABILITIES_TTL_MS = 60_000;
const CATALOGUE_TTL_MS = 10 * 60_000;

export function createGatewayClient(opts: GatewayClientOptions) {
  const base = `${opts.baseUrl.replace(/\/+$/, "")}/internal/v1`;
  const doFetch = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const log = opts.log ?? { info: (m) => console.info(m), error: (m) => console.error(m) };
  const now = opts.now ?? Date.now;
  const caches = new Map<string, { at: number; value: unknown }>();

  async function call<T>(method: "GET" | "DELETE", path: string, schema: ZodType<T>, query?: Record<string, string | undefined>): Promise<GatewayResult<T>> {
    const url = new URL(`${base}${path}`);
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) url.searchParams.set(k, v);
    const label = `${method} ${url.pathname}`;
    const attempts = method === "GET" ? 2 : 1; // one retry on network errors, GETs only

    for (let attempt = 1; attempt <= attempts; attempt++) {
      const started = now();
      let res: Response;
      try {
        res = await doFetch(url, {
          method,
          headers: { authorization: `Bearer ${opts.token}`, accept: "application/json" },
          signal: AbortSignal.timeout(timeoutMs),
          cache: "no-store",
        });
      } catch (e) {
        const kind = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError") ? "timeout" : "network error";
        log.error(`gateway ${label} ${kind} after ${now() - started}ms (attempt ${attempt}/${attempts})`);
        continue;
      }
      log.info(`gateway ${label} ${res.status} ${now() - started}ms`);
      if (!res.ok) return { ok: false, reason: "unavailable", status: res.status };
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        log.error(`gateway ${label}: response is not JSON`);
        return { ok: false, reason: "contract" };
      }
      const parsed = schema.safeParse(body);
      if (!parsed.success) {
        const issues = parsed.error.issues
          .slice(0, 5)
          .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
          .join("; ");
        log.error(`gateway contract error: ${label}: ${issues}`);
        return { ok: false, reason: "contract" };
      }
      return { ok: true, data: parsed.data };
    }
    return { ok: false, reason: "unavailable" };
  }

  async function cached<T>(key: string, ttl: number, load: () => Promise<GatewayResult<T>>): Promise<GatewayResult<T>> {
    const hit = caches.get(key);
    if (hit && now() - hit.at < ttl) return { ok: true, data: hit.value as T };
    const r = await load();
    if (r.ok) caches.set(key, { at: now(), value: r.data });
    return r;
  }

  const capabilities = () => cached<Capabilities>("capabilities", CAPABILITIES_TTL_MS, () => call("GET", "/capabilities", capabilitiesSchema));

  /**
   * Usage calls first check the contract version (cached 60 s). If the gateway can't be asked,
   * the call goes ahead: a down gateway fails on its own.
   */
  async function compatible<T>(run: () => Promise<GatewayResult<T>>): Promise<GatewayResult<T>> {
    const caps = await capabilities();
    if (caps.ok && !isCompatibleContract(caps.data.contract_version)) {
      log.error(`gateway contract mismatch: gateway speaks ${caps.data.contract_version}`);
      return { ok: false, reason: "mismatch" };
    }
    return run();
  }

  const project = (id: string, rest: string) => `/projects/${encodeURIComponent(id)}${rest}`;

  return {
    capabilities,
    catalogue: () => compatible(() => cached<Catalogue>("catalogue", CATALOGUE_TTL_MS, () => call("GET", "/catalogue", catalogueSchema))),
    usage: (projectId: string, day?: string): Promise<GatewayResult<Usage>> =>
      compatible(() => call("GET", project(projectId, "/usage"), usageSchema, { day })),
    overview: (projectId: string, q: { window: OverviewWindow; environmentId?: string }): Promise<GatewayResult<Overview>> =>
      compatible(() => call("GET", project(projectId, "/overview"), overviewSchema, { window: q.window, environment_id: q.environmentId })),
    requests: (projectId: string, q: RequestsQuery = {}): Promise<GatewayResult<RequestsPage>> =>
      compatible(() =>
        call("GET", project(projectId, "/requests"), requestsSchema, {
          limit: q.limit?.toString(),
          cursor: q.cursor,
          environment_id: q.environmentId,
          model: q.model,
          status: q.status,
          tag: q.tag,
        }),
      ),
    keysUsage: (projectId: string): Promise<GatewayResult<KeysUsage>> =>
      compatible(() => call("GET", project(projectId, "/keys-usage"), keysUsageSchema)),
    /** C12 #7. Failure is logged by the caller, never shown (C14). */
    deleteProjectData: (projectId: string) => call("DELETE", project(projectId, "/data"), deleteDataSchema),
    adminUsage: (day?: string): Promise<GatewayResult<AdminUsage>> =>
      compatible(() => call("GET", "/admin/usage", adminUsageSchema, { day })),
  };
}

export type GatewayClient = ReturnType<typeof createGatewayClient>;

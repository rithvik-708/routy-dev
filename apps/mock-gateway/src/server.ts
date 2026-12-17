/**
 * Mock of the gateway's internal API (contract C12), for building the dashboard before the real
 * gateway exists (spec 2.15). Serves fixtures/*.json, rewritten for the requested project, day
 * and window. Not for production: it has no database and trusts its caller.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";

export type LimitState = "ok" | "warning" | "exceeded" | "blocked";
export type Profile = "busy" | "empty";
interface ProjectState {
  profile: Profile;
  state: LimitState;
}

const FIXTURES = new URL("../fixtures/", import.meta.url);
const fixture = <T = unknown>(name: string): T =>
  JSON.parse(readFileSync(new URL(name, FIXTURES), "utf8")) as T;

/** Models the mock's /v1/models lists (C17 uses `fake/any-model`). */
const V1_MODELS = ["auto", "fake/any-model", "openai/gpt-4o-mini"];

const TEMPLATE_PROJECT = "0f3a2b1c-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const TEMPLATE_DAY = "2026-12-27";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATES: LimitState[] = ["ok", "warning", "exceeded", "blocked"];
const PROFILES: Profile[] = ["busy", "empty"];
const WINDOWS = { "24h": { buckets: 24, bucketMs: 3_600_000, factor: 1 / 7 }, "7d": { buckets: 7, bucketMs: 86_400_000, factor: 1 }, "30d": { buckets: 30, bucketMs: 86_400_000, factor: 30 / 7 } } as const;

export interface MockOptions {
  /** ROUTY_INTERNAL_TOKEN; requests to /internal/v1 must carry it as a Bearer token. */
  token: string;
  /** Profile for projects the mock hasn't seen. Default "busy". */
  defaultProfile?: Profile;
  /** Fixed clock, for tests. */
  now?: () => Date;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const digest = (s: string) => createHash("sha256").update(s).digest();
const utcDay = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => utcDay(new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000));
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Split `total` into integer parts by `weights`, summing exactly to `total`. */
function split(total: number, weights: number[], decimals = 0): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const f = 10 ** decimals;
  const parts = weights.map((w) => Math.floor(((total * w) / sum) * f) / f);
  const rest = Math.round((total - parts.reduce((a, b) => a + b, 0)) * f) / f;
  parts[parts.length - 1] = Math.round((parts[parts.length - 1]! + rest) * f) / f;
  return parts;
}

export function createMockGateway(opts: MockOptions): Server {
  const projects = new Map<string, ProjectState>();
  let capabilityOverrides: Record<string, unknown> = {};
  const now = opts.now ?? (() => new Date());
  const tokenDigest = digest(`Bearer ${opts.token}`);

  const stateOf = (id: string): ProjectState => {
    let s = projects.get(id);
    if (!s) {
      s = { profile: opts.defaultProfile ?? "busy", state: "ok" };
      projects.set(id, s);
    }
    return s;
  };

  function usage(projectId: string, day: string) {
    const s = stateOf(projectId);
    const name = s.profile === "empty" && s.state === "ok" ? "usage-empty.json" : `usage-${s.state}.json`;
    const raw = readFileSync(new URL(name, FIXTURES), "utf8")
      .replaceAll(TEMPLATE_PROJECT, projectId)
      .replaceAll(addDays(TEMPLATE_DAY, 1), addDays(day, 1))
      .replaceAll(TEMPLATE_DAY, day);
    return JSON.parse(raw) as Record<string, unknown>;
  }

  function overview(projectId: string, window: keyof typeof WINDOWS) {
    const s = stateOf(projectId);
    const o = fixture<Record<string, any>>(`overview-${s.profile}.json`);
    const w = WINDOWS[window];
    const scaleInt = (n: number) => Math.round(n * w.factor);
    const scaleUsd = (n: number) => round4(n * w.factor);
    const t = o.totals;
    for (const k of ["requests", "errors", "input_tokens", "output_tokens", "cached_input_tokens", "unpriced_requests"]) t[k] = scaleInt(t[k]);
    t.cost_usd = scaleUsd(t.cost_usd);
    for (const m of o.by_model) {
      for (const k of ["requests", "input_tokens", "output_tokens", "cached_input_tokens"]) m[k] = scaleInt(m[k]);
      m.cost_usd = scaleUsd(m.cost_usd);
    }
    for (const g of o.by_tag) {
      g.requests = scaleInt(g.requests);
      g.cost_usd = scaleUsd(g.cost_usd);
    }
    for (const k of ["decisions", "would_switch"]) o.shadow[k] = scaleInt(o.shadow[k]);
    o.shadow.estimated_saving_usd = scaleUsd(o.shadow.estimated_saving_usd);
    for (const m of o.shadow.top_moves) {
      m.requests = scaleInt(m.requests);
      m.estimated_saving_usd = scaleUsd(m.estimated_saving_usd);
    }
    o.proxied_requests = scaleInt(o.proxied_requests);

    // Buckets end at the start of the next hour (24h) or the next UTC day (7d, 30d).
    const end = new Date(now());
    if (w.bucketMs === 3_600_000) end.setUTCMinutes(0, 0, 0), end.setUTCHours(end.getUTCHours() + 1);
    else end.setUTCHours(0, 0, 0, 0), end.setUTCDate(end.getUTCDate() + 1);
    const from = new Date(end.getTime() - w.buckets * w.bucketMs);
    const weights = Array.from({ length: w.buckets }, (_, i) =>
      w.bucketMs === 3_600_000 ? 1.2 + Math.sin(((i + from.getUTCHours() - 3) / 24) * 2 * Math.PI) : 1 + 0.25 * Math.sin(i * 1.3),
    );
    const req = split(t.requests, weights);
    const err = split(t.errors, weights);
    const cost = split(t.cost_usd, weights, 4);
    o.window = { from: from.toISOString().replace(".000", ""), to: end.toISOString().replace(".000", ""), bucket: w.bucketMs === 3_600_000 ? "hour" : "day" };
    o.series = weights.map((_, i) => ({
      t: new Date(from.getTime() + i * w.bucketMs).toISOString().replace(".000", ""),
      requests: req[i],
      errors: err[i],
      cost_usd: cost[i],
    }));
    return o;
  }

  function requests(projectId: string, q: URLSearchParams) {
    const s = stateOf(projectId);
    const limit = q.has("limit") ? Number(q.get("limit")) : 50;
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new HttpError(400, "bad_request", "limit must be 1–200");
    const envId = q.get("environment_id");
    if (envId !== null && !UUID_RE.test(envId)) throw new HttpError(400, "bad_request", "environment_id must be a uuid");
    const status = q.get("status");
    if (status !== null && status !== "success" && status !== "error") throw new HttpError(400, "bad_request", "status must be success or error");
    let offset = 0;
    const cursor = q.get("cursor");
    if (cursor) {
      const decoded = /^[A-Za-z0-9_-]{1,16}$/.test(cursor) ? Buffer.from(cursor, "base64url").toString() : "";
      if (!/^\d{1,6}$/.test(decoded)) throw new HttpError(400, "bad_request", "bad cursor");
      offset = Number(decoded);
    }
    const base = now().getTime();
    const all = fixture<{ items: Record<string, any>[] }>(`requests-${s.profile}.json`)
      .items.map(({ _seconds_ago, ...item }): Record<string, any> => ({
        ...item,
        created_at: new Date(base - (_seconds_ago as number) * 1000).toISOString().replace(/\.\d{3}Z$/, "Z"),
      }))
      // Template environment ids never match a real one, so the mock ignores unknown ones.
      .filter((i) => !envId || !(Object.values(TEMPLATE_ENVS) as string[]).includes(envId) || i.environment_id === envId)
      .filter((i) => !q.get("model") || i.served_model === q.get("model") || i.requested_model === q.get("model"))
      .filter((i) => !status || i.status === status)
      .filter((i) => !q.get("tag") || i.tag === q.get("tag"));
    const page = all.slice(offset, offset + limit);
    const next = offset + limit < all.length ? Buffer.from(String(offset + limit)).toString("base64url") : null;
    return { items: page, next_cursor: next };
  }

  function adminUsage(day: string) {
    const rows = [...projects.keys()].map((id) => {
      const u = usage(id, day) as Record<string, any>;
      return {
        project_id: id,
        requests: u.requests,
        unanalysed_requests: u.unanalysed_requests,
        blocked_requests: u.blocked_requests,
        cost_usd: u.cost_usd,
        state: u.state,
      };
    });
    rows.sort((a, b) => b.requests - a.requests);
    return { day, projects: rows.slice(0, 200) };
  }

  async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 10_000) throw new HttpError(413, "too_large", "body too large");
    }
    try {
      const v = JSON.parse(body || "{}");
      if (v && typeof v === "object" && !Array.isArray(v)) return v;
    } catch {}
    throw new HttpError(400, "bad_request", "body must be a JSON object");
  }

  async function route(req: IncomingMessage, url: URL): Promise<[number, unknown, Record<string, string>?]> {
    const path = url.pathname;
    const method = req.method ?? "GET";

    // A tiny public /v1 for routy-cli's `init` (GET /v1/models) and `test` (one chat completion).
    // Accepts any well-formed Routy key; the environment comes from its prefix.
    if (path === "/v1/models" || path === "/v1/chat/completions") {
      const m = /^Bearer rty_(prod|stg|dev)_[0-9A-Za-z]{32}$/.exec(req.headers.authorization ?? "");
      if (!m) throw new HttpError(401, "invalid_api_key", "Missing or invalid Routy API key.");
      const environment = { prod: "production", stg: "staging", dev: "development" }[m[1] as "prod" | "stg" | "dev"];
      if (path === "/v1/models" && method === "GET") {
        return [200, { object: "list", data: V1_MODELS.map((id) => ({ id, object: "model", owned_by: id === "auto" ? "routy" : id.split("/")[0] })) }];
      }
      if (path === "/v1/chat/completions" && method === "POST") {
        const body = await readJson(req);
        const requested = typeof body.model === "string" ? body.model : "";
        if (!requested) throw new HttpError(400, "invalid_request", "model is required");
        const served = requested === "auto" ? "fake/any-model" : requested;
        const created = Math.floor(now().getTime() / 1000);
        return [
          200,
          {
            id: `chatcmpl-mock-${created}`,
            object: "chat.completion",
            created,
            model: served,
            choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 },
          },
          { "x-routy-model": served, "x-routy-environment": environment, "x-routy-limit": "ok", "x-routy-analysed": "true" },
        ];
      }
      throw new HttpError(405, "method_not_allowed", "Method not allowed.");
    }

    // Fake provider for credential verification tests (2.15).
    if (path === "/fake-provider/v1/models" && method === "GET") {
      const auth = req.headers.authorization ?? "";
      if (!auth.startsWith("Bearer ") || auth === "Bearer bad-key" || auth.length <= 7) {
        return [401, { error: { message: "Invalid API key", type: "invalid_request_error", code: "invalid_api_key" } }];
      }
      return [200, { object: "list", data: [{ id: "any-model", object: "model", owned_by: "fake" }] }];
    }

    // Test controls. Bound to 127.0.0.1 only; no auth.
    if (path === "/__mock/state" && method === "POST") {
      const body = await readJson(req);
      const id = body.project_id;
      if (typeof id !== "string" || !UUID_RE.test(id)) throw new HttpError(400, "bad_request", "project_id must be a uuid");
      const s = stateOf(id);
      if (body.state !== undefined) {
        if (!STATES.includes(body.state as LimitState)) throw new HttpError(400, "bad_request", `state must be one of ${STATES.join(", ")}`);
        s.state = body.state as LimitState;
      }
      if (body.profile !== undefined) {
        if (!PROFILES.includes(body.profile as Profile)) throw new HttpError(400, "bad_request", `profile must be one of ${PROFILES.join(", ")}`);
        s.profile = body.profile as Profile;
      }
      return [200, { project_id: id, ...s }];
    }
    if (path === "/__mock/capabilities" && method === "POST") {
      capabilityOverrides = await readJson(req);
      return [200, { ...fixture<object>("capabilities.json"), ...capabilityOverrides }];
    }
    if (path === "/__mock/reset" && method === "POST") {
      projects.clear();
      capabilityOverrides = {};
      return [200, { reset: true }];
    }

    if (!path.startsWith("/internal/v1/")) throw new HttpError(404, "not_found", "Unknown route.");
    if (!timingSafeEqual(digest(req.headers.authorization ?? ""), tokenDigest)) {
      throw new HttpError(401, "unauthorized", "Missing or wrong internal token.");
    }

    const rest = path.slice("/internal/v1".length);
    const q = url.searchParams;
    const dayParam = () => {
      const d = q.get("day") ?? utcDay(now());
      if (!DAY_RE.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`))) throw new HttpError(400, "bad_request", "day must be YYYY-MM-DD");
      return d;
    };

    if (method === "GET" && rest === "/capabilities") return [200, { ...fixture<object>("capabilities.json"), ...capabilityOverrides }];
    if (method === "GET" && rest === "/catalogue") return [200, fixture("catalogue.json")];
    if (method === "GET" && rest === "/admin/usage") return [200, adminUsage(dayParam())];

    const m = /^\/projects\/([^/]+)\/(usage|overview|requests|keys-usage|data)$/.exec(rest);
    if (m) {
      const [, id, what] = m as unknown as [string, string, string];
      if (!UUID_RE.test(id)) throw new HttpError(400, "bad_request", "project id must be a lowercase uuid");
      if (method === "GET" && what === "usage") return [200, usage(id, dayParam())];
      if (method === "GET" && what === "overview") {
        const window = q.get("window") ?? "7d";
        if (!(window in WINDOWS)) throw new HttpError(400, "bad_request", "window must be 24h, 7d or 30d");
        const env = q.get("environment_id");
        if (env !== null && !UUID_RE.test(env)) throw new HttpError(400, "bad_request", "environment_id must be a uuid");
        return [200, overview(id, window as keyof typeof WINDOWS)];
      }
      if (method === "GET" && what === "requests") return [200, requests(id, q)];
      if (method === "GET" && what === "keys-usage") return [200, fixture(`keys-usage-${stateOf(id).profile}.json`)];
      if (method === "DELETE" && what === "data") {
        projects.set(id, { profile: "empty", state: "ok" });
        return [202, { accepted: true }];
      }
    }
    throw new HttpError(404, "not_found", "Unknown route.");
  }

  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://mock.invalid");
    let status: number;
    let body: unknown;
    let headers: Record<string, string> | undefined;
    try {
      [status, body, headers] = await route(req, url);
    } catch (e) {
      if (e instanceof HttpError) [status, body] = [e.status, { error: { code: e.code, message: e.message } }];
      else {
        console.error("mock gateway error:", e);
        [status, body] = [500, { error: { code: "internal", message: "Mock gateway error." } }];
      }
    }
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(JSON.stringify(body));
  });
}

/** Environment ids used in the fixtures. */
export const TEMPLATE_ENVS = {
  production: "1a2b3c4d-0000-4000-8000-000000000001",
  staging: "1a2b3c4d-0000-4000-8000-000000000002",
  development: "1a2b3c4d-0000-4000-8000-000000000003",
} as const;

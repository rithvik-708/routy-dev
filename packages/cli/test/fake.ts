import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Io } from "../src/context";
import { keyPrefix } from "../src/common";
import { main } from "../src/main";

export const APP = "http://app.test";
export const API = "http://api.test";
export const TOKEN = `rty_cli_${"T".repeat(40)}`;

interface FakeKey {
  id: string;
  name: string;
  environment: string;
  key: string;
  revoked: boolean;
}
interface FakeProject {
  id: string;
  slug: string;
  name: string;
  providers: { slug: string; provider: string; scope: string; last4: string; status: string }[];
}

/** An in-memory dashboard CLI API + gateway /v1, enough to drive every command. */
export class FakeServer {
  device: "pending" | "approved" | "denied" | "expired" = "pending";
  devicePolls = 0;
  slowDownOnce = false;
  tokens = new Set<string>([TOKEN]);
  projects: FakeProject[] = [];
  keys: FakeKey[] = [];
  calls: { method: string; path: string; body: unknown; auth: string | null }[] = [];
  serverError = false;
  private n = 0;

  addProject(slug: string, providers: FakeProject["providers"] = []) {
    const p = { id: `p-${slug}`, slug, name: slug, providers };
    this.projects.push(p);
    return p;
  }

  fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const auth = new Headers(init?.headers).get("authorization");
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    this.calls.push({ method, path: url.pathname + url.search, body, auth });
    if (url.hostname === "down.test") throw new TypeError("fetch failed");
    const json = (status: number, data: unknown, headers: Record<string, string> = {}) =>
      new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
    if (this.serverError) return json(500, { error: { code: "internal", message: "boom" } });

    if (url.origin === API) return this.gateway(url, method, auth, body, json);
    const path = url.pathname;
    if (path === "/api/cli/config") return json(200, { api_origin: API, app_origin: APP, min_cli_version: "0.1.0" });
    if (path === "/api/cli/device/start")
      return json(200, {
        device_code: "D".repeat(40),
        user_code: "BCDF-GHJK",
        verification_uri: `${APP}/device`,
        verification_uri_complete: `${APP}/device?code=BCDF-GHJK`,
        expires_in: 600,
        interval: 5,
      });
    if (path === "/api/cli/device/token") {
      this.devicePolls++;
      if (this.slowDownOnce) {
        this.slowDownOnce = false;
        return json(400, { error: "slow_down" });
      }
      if (this.device === "approved") return json(200, { access_token: TOKEN, token_type: "bearer", expires_in: 7776000, user: { email: "dev@example.com" } });
      const e = { pending: "authorization_pending", denied: "access_denied", expired: "expired_token" }[this.device];
      return json(400, { error: e });
    }

    if (!auth || !this.tokens.has(auth.replace("Bearer ", ""))) return json(401, { error: { code: "unauthorized", message: "Not logged in, or the CLI token expired. Run `routy login`." } });
    if (path === "/api/cli/me") return json(200, { user: { id: "u1", email: "dev@example.com" }, org: { id: "o1", name: "Dev's team", effective_plan: "pro", trial_ends_at: null } });
    if (path === "/api/cli/logout") {
      this.tokens.delete(auth.replace("Bearer ", ""));
      return json(200, { ok: true });
    }
    const envs = (id: string) => ["production", "staging", "development"].map((n) => ({ id: `${id}-${n}`, name: n, mode: "shadow" }));
    if (path === "/api/cli/projects" && method === "GET") return json(200, { projects: this.projects.map((p) => ({ ...p, environments: envs(p.id) })) });
    if (path === "/api/cli/projects" && method === "POST") {
      const slug = String(body.name).toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const p = this.addProject(slug);
      return json(201, { ...p, environments: envs(p.id) });
    }
    const m = /^\/api\/cli\/projects\/([^/]+)\/(providers|keys|status)(?:\/([^/]+))?$/.exec(path);
    const project = m && this.projects.find((p) => p.id === m[1]);
    if (!m || !project) return json(404, { error: { code: "not_found", message: "Not found." } });
    if (m[2] === "providers") {
      if (body.api_key === "sk-unreachable" && !body.force) return json(400, { error: { code: "provider_unreachable", message: "Couldn't reach OpenAI to check the key (timeout)." } });
      project.providers.push({ slug: body.provider, provider: body.provider, scope: body.scope ?? "all", last4: body.api_key.slice(-4), status: "active" });
      return json(201, { id: "c1", slug: body.provider, last4: body.api_key.slice(-4), verified: true });
    }
    if (m[2] === "status") return json(200, { environment: { name: url.searchParams.get("environment"), mode: "shadow" }, usage: { requests: 2, limit: 1000, state: "ok", cost_usd: "0.0012", resets_at: "2026-12-18T00:00:00Z" } });
    if (m[2] === "keys" && method === "GET") {
      const keys = this.keys.filter((k) => !k.revoked && k.id.startsWith(project.id));
      return json(200, { keys: keys.map((k) => ({ id: k.id, name: k.name, environment: k.environment, display_prefix: keyPrefix(k.key), created_at: "2026-12-17T00:00:00Z", created_via: "cli" })) });
    }
    if (m[2] === "keys" && method === "POST") {
      const short = { production: "prod", staging: "stg", development: "dev" }[body.environment as string]!;
      const key = `rty_${short}_${String(++this.n).padStart(32, "k")}`;
      const k = { id: `${project.id}-k${this.n}`, name: body.name ?? "key", environment: body.environment, key, revoked: false };
      this.keys.push(k);
      return json(201, { id: k.id, key, display_prefix: keyPrefix(key), environment: k.environment, name: k.name });
    }
    if (m[2] === "keys" && method === "DELETE") {
      const k = this.keys.find((x) => x.id === m[3]);
      if (k) k.revoked = true;
      return json(200, { ok: true });
    }
    return json(404, { error: { code: "not_found", message: "Not found." } });
  }) as typeof fetch;

  private gateway(url: URL, method: string, auth: string | null, body: any, json: (s: number, d: unknown, h?: Record<string, string>) => Response) {
    const key = this.keys.find((k) => `Bearer ${k.key}` === auth && !k.revoked);
    if (!key) return json(401, { error: { code: "invalid_api_key", message: "Invalid Routy key." } });
    if (url.pathname === "/v1/models") return json(200, { object: "list", data: [{ id: "auto" }, { id: "fake/any-model" }, { id: "fake/other" }] });
    if (url.pathname === "/v1/chat/completions" && method === "POST")
      return json(200, { choices: [{ message: { content: "OK" } }] }, { "x-routy-model": body.model, "x-routy-environment": key.environment, "x-routy-limit": "ok" });
    return json(404, { error: { code: "not_found", message: "?" } });
  }
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
  json: any;
}

/** A sandbox: a temp project folder and config folder, a fake clock that `sleep` advances. */
export function sandbox(server: FakeServer, opts: { tty?: boolean; answers?: string[]; git?: Io["run"] } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "routy-cli-app-"));
  const config = mkdtempSync(join(tmpdir(), "routy-cli-config-"));
  let clock = Date.parse("2026-12-17T10:00:00Z");
  const opened: string[] = [];
  const answers = [...(opts.answers ?? [])];
  const run = async (args: string[], env: Record<string, string> = {}): Promise<RunResult> => {
    let stdout = "";
    let stderr = "";
    const io: Io = {
      argv: args,
      env: { XDG_CONFIG_HOME: config, ROUTY_APP_URL: APP, DISPLAY: ":0", ...env },
      cwd,
      platform: "linux",
      homedir: cwd,
      hostname: "Dev Laptop.local",
      stdout: (s) => void (stdout += s),
      stderr: (s) => void (stderr += s),
      stdinIsTTY: !!opts.tty,
      stdoutIsTTY: !!opts.tty,
      fetch: server.fetch,
      sleep: async (ms) => void (clock += ms),
      now: () => new Date(clock),
      openBrowser: (u) => (opened.push(u), true),
      ask: async () => answers.shift() ?? "",
      run: opts.git ?? (() => ({ code: -1, stdout: "" })),
    };
    const code = await main(io);
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(stdout);
    } catch {
      /* human output */
    }
    return { code, stdout, stderr, json: parsed };
  };
  return { cwd, config, run, opened, advance: (ms: number) => void (clock += ms) };
}

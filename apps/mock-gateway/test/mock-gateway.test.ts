import { readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import {
  type LimitState,
  adminUsageSchema,
  capabilitiesSchema,
  catalogueSchema,
  deleteDataSchema,
  gatewayErrorSchema,
  keysUsageSchema,
  limitStateFor,
  overviewSchema,
  requestsSchema,
  usageSchema,
} from "@routy/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ZodType } from "zod";
import { createMockGateway } from "../src/server";

const TOKEN = "test-internal-token-0123456789abcdef0123";
const NOW = new Date("2026-12-27T14:35:12Z");
const P = "7d1b6c52-3a4e-4b8f-9c2d-1e0f5a6b7c8d";
const FIXTURES = new URL("../fixtures/", import.meta.url);

const SCHEMA_FOR: Record<string, ZodType> = {
  capabilities: capabilitiesSchema,
  catalogue: catalogueSchema,
  usage: usageSchema,
  overview: overviewSchema,
  requests: requestsSchema,
  "keys-usage": keysUsageSchema,
};

describe("fixtures", () => {
  const files = readdirSync(FIXTURES).filter((f) => f.endsWith(".json"));
  it.each(files)("%s parses with its C12 schema", (file) => {
    const kind = Object.keys(SCHEMA_FOR)
      .sort((a, b) => b.length - a.length)
      .find((k) => file.startsWith(k));
    expect(kind, `no schema for ${file}`).toBeDefined();
    const data = JSON.parse(readFileSync(new URL(file, FIXTURES), "utf8"));
    const r = SCHEMA_FOR[kind!]!.safeParse(data);
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true);
  });

  it.each(["ok", "warning", "exceeded", "blocked"] as LimitState[])("usage-%s matches C10's thresholds", (state) => {
    const u = usageSchema.parse(JSON.parse(readFileSync(new URL(`usage-${state}.json`, FIXTURES), "utf8")));
    expect(u.state).toBe(state);
    expect(limitStateFor(u.requests, u.limit)).toBe(state);
    expect(u.analysed_requests + u.unanalysed_requests + u.blocked_requests).toBe(u.requests);
  });

  it("a usage fixture with a missing field fails the schema", () => {
    const { cost_usd: _, ...broken } = JSON.parse(readFileSync(new URL("usage-ok.json", FIXTURES), "utf8"));
    expect(usageSchema.safeParse(broken).success).toBe(false);
  });
});

describe("mock gateway", () => {
  const server = createMockGateway({ token: TOKEN, now: () => NOW });
  let base: string;

  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));
  beforeEach(async () => {
    await fetch(`${base}/__mock/reset`, { method: "POST" });
  });

  const call = async (path: string, init: RequestInit = {}, token: string | null = TOKEN) => {
    const headers = new Headers(init.headers);
    if (token) headers.set("authorization", `Bearer ${token}`);
    const res = await fetch(`${base}${path}`, { ...init, headers });
    return { status: res.status, body: (await res.json()) as any };
  };
  const setState = (body: object) =>
    call("/__mock/state", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }, null);

  it("answers 401 without the right token, in the C12 error shape", async () => {
    for (const token of [null, "wrong", `${TOKEN}x`]) {
      const r = await call("/internal/v1/capabilities", {}, token);
      expect(r.status).toBe(401);
      expect(gatewayErrorSchema.parse(r.body).error.code).toBe("unauthorized");
    }
  });

  it("serves every C12 endpoint in the contract's shape", async () => {
    expect(capabilitiesSchema.parse((await call("/internal/v1/capabilities")).body).contract_version).toBe("1.0");
    expect(catalogueSchema.parse((await call("/internal/v1/catalogue")).body).models.length).toBeGreaterThan(0);
    const u = usageSchema.parse((await call(`/internal/v1/projects/${P}/usage`)).body);
    expect(u).toMatchObject({ project_id: P, day: "2026-12-27", resets_at: "2026-12-28T00:00:00Z", state: "ok" });
    overviewSchema.parse((await call(`/internal/v1/projects/${P}/overview?window=24h`)).body);
    requestsSchema.parse((await call(`/internal/v1/projects/${P}/requests`)).body);
    keysUsageSchema.parse((await call(`/internal/v1/projects/${P}/keys-usage`)).body);
    expect(adminUsageSchema.parse((await call("/internal/v1/admin/usage")).body).projects.map((p) => p.project_id)).toContain(P);
    const d = await call(`/internal/v1/projects/${P}/data`, { method: "DELETE" });
    expect(d.status).toBe(202);
    deleteDataSchema.parse(d.body);
  });

  it("rewrites the day and its timestamps", async () => {
    await setState({ project_id: P, state: "exceeded" });
    const u = usageSchema.parse((await call(`/internal/v1/projects/${P}/usage?day=2027-01-03`)).body);
    expect(u).toMatchObject({ day: "2027-01-03", resets_at: "2027-01-04T00:00:00Z", exceeded_at: "2027-01-03T09:02:13Z" });
  });

  it("switches a project's limit state with /__mock/state", async () => {
    for (const state of ["warning", "exceeded", "blocked", "ok"] as const) {
      expect((await setState({ project_id: P, state })).status).toBe(200);
      expect(usageSchema.parse((await call(`/internal/v1/projects/${P}/usage`)).body).state).toBe(state);
    }
    expect((await setState({ project_id: P, state: "nope" })).status).toBe(400);
    expect((await setState({ project_id: "not-a-uuid", state: "ok" })).status).toBe(400);
  });

  it("serves an empty project as zeros and empty lists", async () => {
    await setState({ project_id: P, profile: "empty" });
    const u = usageSchema.parse((await call(`/internal/v1/projects/${P}/usage`)).body);
    expect(u).toMatchObject({ requests: 0, cost_usd: 0, state: "ok" });
    const o = overviewSchema.parse((await call(`/internal/v1/projects/${P}/overview`)).body);
    expect(o.totals.requests).toBe(0);
    expect(o.series.every((s) => s.requests === 0)).toBe(true);
    expect(requestsSchema.parse((await call(`/internal/v1/projects/${P}/requests`)).body).items).toEqual([]);
  });

  it.each([
    ["24h", 24, "hour", "2026-12-26T15:00:00Z", "2026-12-27T15:00:00Z"],
    ["7d", 7, "day", "2026-12-21T00:00:00Z", "2026-12-28T00:00:00Z"],
    ["30d", 30, "day", "2026-11-28T00:00:00Z", "2026-12-28T00:00:00Z"],
  ])("overview %s has every bucket, oldest first, summing to the totals", async (window, n, bucket, from, to) => {
    const o = overviewSchema.parse((await call(`/internal/v1/projects/${P}/overview?window=${window}`)).body);
    expect(o.window).toEqual({ from, to, bucket });
    expect(o.series).toHaveLength(n);
    expect(o.series[0]!.t).toBe(from);
    expect(o.series.reduce((a, s) => a + s.requests, 0)).toBe(o.totals.requests);
    expect(o.series.reduce((a, s) => a + s.errors, 0)).toBe(o.totals.errors);
    expect(o.series.reduce((a, s) => a + s.cost_usd, 0)).toBeCloseTo(o.totals.cost_usd, 3);
    expect(o.by_tag.at(-1)!.tag).toBeNull();
  });

  it("pages through requests newest first with an opaque cursor", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let last = Infinity;
    do {
      const page = requestsSchema.parse(
        (await call(`/internal/v1/projects/${P}/requests?limit=50${cursor ? `&cursor=${cursor}` : ""}`)).body,
      );
      for (const i of page.items) {
        const t = Date.parse(i.created_at);
        expect(t).toBeLessThanOrEqual(last);
        last = t;
        seen.push(i.request_id);
      }
      cursor = page.next_cursor;
    } while (cursor);
    expect(seen).toHaveLength(120);
    expect(new Set(seen).size).toBe(120);
  });

  it("filters requests and validates parameters", async () => {
    const errors = requestsSchema.parse((await call(`/internal/v1/projects/${P}/requests?status=error&limit=200`)).body);
    expect(errors.items.length).toBeGreaterThan(0);
    expect(errors.items.every((i) => i.status === "error")).toBe(true);
    const tagged = requestsSchema.parse((await call(`/internal/v1/projects/${P}/requests?tag=support-bot&limit=200`)).body);
    expect(tagged.items.every((i) => i.tag === "support-bot")).toBe(true);
    for (const q of ["limit=0", "limit=201", "status=maybe", "environment_id=x", "cursor=%%%"]) {
      expect((await call(`/internal/v1/projects/${P}/requests?${q}`)).status, q).toBe(400);
    }
    expect((await call(`/internal/v1/projects/${P}/overview?window=1y`)).status).toBe(400);
    expect((await call(`/internal/v1/projects/${P}/usage?day=27-12-2026`)).status).toBe(400);
    expect((await call(`/internal/v1/projects/NOT-A-UUID/usage`)).status).toBe(400);
    expect((await call(`/internal/v1/nope`)).status).toBe(404);
  });

  it("overrides capabilities for tests (e.g. a major version bump, or mode auto)", async () => {
    await call("/__mock/capabilities", { method: "POST", body: JSON.stringify({ contract_version: "2.0", modes: ["shadow", "passthrough", "auto"] }) }, null);
    expect(capabilitiesSchema.parse((await call("/internal/v1/capabilities")).body)).toMatchObject({ contract_version: "2.0", modes: ["shadow", "passthrough", "auto"] });
  });

  it("serves a fake provider: 200 for any Bearer key except bad-key", async () => {
    const models = (key: string | null) => call("/fake-provider/v1/models", {}, key);
    expect((await models("sk-anything")).status).toBe(200);
    expect((await models("bad-key")).status).toBe(401);
    expect((await models(null)).status).toBe(401);
  });
  it("serves a tiny /v1 for routy-cli: models and one chat completion, Routy keys only", async () => {
    const key = `rty_stg_${"a".repeat(32)}`;
    const models = await call("/v1/models", {}, key);
    expect(models.status).toBe(200);
    expect(models.body.data.map((m: { id: string }) => m.id)).toEqual(["auto", "fake/any-model", "openai/gpt-4o-mini"]);
    expect((await call("/v1/models", {}, "sk-not-routy")).status).toBe(401);
    expect((await call("/v1/models", {}, TOKEN)).status).toBe(401);

    const res = await fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: "fake/any-model", messages: [{ role: "user", content: "Reply with OK" }], max_tokens: 5 }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-routy-model")).toBe("fake/any-model");
    expect(res.headers.get("x-routy-environment")).toBe("staging");
    expect(res.headers.get("x-routy-limit")).toBe("ok");
    expect(((await res.json()) as any).choices[0].message.content).toBe("OK");
  });
});

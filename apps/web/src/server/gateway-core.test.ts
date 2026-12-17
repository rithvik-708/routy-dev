import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createGatewayClient } from "./gateway-core";

const FIX = new URL("../../../mock-gateway/fixtures/", import.meta.url);
const fixture = (name: string) => JSON.parse(readFileSync(new URL(name, FIX), "utf8"));
const TOKEN = "secret-internal-token-0123456789abcdef";
const P = "0f3a2b1c-4d5e-4f60-8a7b-9c0d1e2f3a4b";

function setup(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: { url: string; auth: string | null }[] = [];
  const lines: string[] = [];
  const fetchStub = vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url: url.toString(), auth: new Headers(init?.headers).get("authorization") });
    const handler = routes[url.pathname];
    if (!handler) return new Response(JSON.stringify({ error: { code: "not_found", message: "" } }), { status: 404 });
    return handler();
  });
  let t = 0;
  const client = createGatewayClient({
    baseUrl: "http://gw.test/",
    token: TOKEN,
    fetch: fetchStub as typeof fetch,
    log: { info: (m) => lines.push(m), error: (m) => lines.push(m) },
    now: () => (t += 5),
  });
  return { client, calls, lines, fetchStub, advance: (ms: number) => (t += ms) };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const caps = (over: object = {}) => () => json({ ...fixture("capabilities.json"), ...over });

describe("gateway client", () => {
  it("sends the internal token, parses the response, and never logs the token", async () => {
    const { client, calls, lines } = setup({
      "/internal/v1/capabilities": caps(),
      [`/internal/v1/projects/${P}/usage`]: () => json(fixture("usage-warning.json")),
    });
    const r = await client.usage(P, "2026-12-27");
    expect(r).toMatchObject({ ok: true, data: { state: "warning", limit: 5000 } });
    expect(calls.at(-1)).toEqual({ url: `http://gw.test/internal/v1/projects/${P}/usage?day=2026-12-27`, auth: `Bearer ${TOKEN}` });
    expect(lines.some((l) => /gateway GET \/internal\/v1\/projects\/.+\/usage 200 \d+ms/.test(l))).toBe(true);
    expect(lines.join("\n")).not.toContain(TOKEN);
  });

  it("logs a contract error and falls back when a field is missing", async () => {
    const broken = fixture("usage-ok.json");
    delete broken.cost_usd;
    const { client, lines } = setup({
      "/internal/v1/capabilities": caps(),
      [`/internal/v1/projects/${P}/usage`]: () => json(broken),
    });
    expect(await client.usage(P)).toEqual({ ok: false, reason: "contract" });
    expect(lines.some((l) => l.includes("gateway contract error") && l.includes("cost_usd"))).toBe(true);
  });

  it("allows unknown extra fields", async () => {
    const { client } = setup({
      "/internal/v1/capabilities": caps({ something_new: 1 }),
      "/internal/v1/catalogue": () => json({ ...fixture("catalogue.json"), extra: true }),
    });
    expect((await client.catalogue()).ok).toBe(true);
  });

  it("refuses usage calls when the contract major differs", async () => {
    const { client, calls, lines } = setup({
      "/internal/v1/capabilities": caps({ contract_version: "2.0" }),
      [`/internal/v1/projects/${P}/usage`]: () => json(fixture("usage-ok.json")),
    });
    expect(await client.usage(P)).toEqual({ ok: false, reason: "mismatch" });
    expect(calls.some((c) => c.url.includes("/usage"))).toBe(false);
    expect(lines.some((l) => l.includes("contract mismatch"))).toBe(true);
    // Capabilities themselves still come through, for the admin banner.
    expect(await client.capabilities()).toMatchObject({ ok: true, data: { contract_version: "2.0" } });
  });

  it("accepts a newer minor version", async () => {
    const { client } = setup({
      "/internal/v1/capabilities": caps({ contract_version: "1.3" }),
      [`/internal/v1/projects/${P}/keys-usage`]: () => json(fixture("keys-usage-busy.json")),
    });
    expect((await client.keysUsage(P)).ok).toBe(true);
  });

  it("retries a GET once on a network error, then gives up", async () => {
    let n = 0;
    const { client, lines } = setup({
      "/internal/v1/capabilities": () => {
        n++;
        throw new TypeError("fetch failed");
      },
    });
    expect(await client.capabilities()).toEqual({ ok: false, reason: "unavailable" });
    expect(n).toBe(2);
    expect(lines.filter((l) => l.includes("network error"))).toHaveLength(2);
  });

  it("recovers on the retry", async () => {
    let n = 0;
    const { client } = setup({
      "/internal/v1/capabilities": () => {
        if (n++ === 0) throw new TypeError("fetch failed");
        return caps()();
      },
    });
    expect((await client.capabilities()).ok).toBe(true);
  });

  it("does not retry HTTP errors, and reports the status", async () => {
    let n = 0;
    const { client } = setup({
      "/internal/v1/capabilities": () => (n++, json({ error: { code: "internal", message: "x" } }, 500)),
    });
    expect(await client.capabilities()).toEqual({ ok: false, reason: "unavailable", status: 500 });
    expect(n).toBe(1);
  });

  it("does not retry a DELETE", async () => {
    let n = 0;
    const { client } = setup({
      [`/internal/v1/projects/${P}/data`]: () => {
        n++;
        throw new TypeError("fetch failed");
      },
    });
    expect(await client.deleteProjectData(P)).toEqual({ ok: false, reason: "unavailable" });
    expect(n).toBe(1);
  });

  it("times out after the configured time", async () => {
    const lines: string[] = [];
    const client = createGatewayClient({
      baseUrl: "http://gw.test",
      token: TOKEN,
      timeoutMs: 20,
      log: { info: (m) => lines.push(m), error: (m) => lines.push(m) },
      fetch: ((_: unknown, init?: RequestInit) =>
        new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)))) as typeof fetch,
    });
    expect(await client.capabilities()).toEqual({ ok: false, reason: "unavailable" });
    expect(lines.filter((l) => l.includes("timeout"))).toHaveLength(2);
  });

  it("caches capabilities for 60 s and the catalogue for 10 min", async () => {
    const { client, fetchStub, advance } = setup({
      "/internal/v1/capabilities": caps(),
      "/internal/v1/catalogue": () => json(fixture("catalogue.json")),
    });
    await client.catalogue();
    await client.catalogue();
    const count = (p: string) => fetchStub.mock.calls.filter(([u]) => String(u).endsWith(p)).length;
    expect(count("/capabilities")).toBe(1);
    expect(count("/catalogue")).toBe(1);
    advance(61_000);
    await client.catalogue();
    expect(count("/capabilities")).toBe(2);
    expect(count("/catalogue")).toBe(1);
    advance(10 * 60_000);
    await client.catalogue();
    expect(count("/catalogue")).toBe(2);
  });

  it("passes request filters as query parameters", async () => {
    const { client, calls } = setup({
      "/internal/v1/capabilities": caps(),
      [`/internal/v1/projects/${P}/requests`]: () => json(fixture("requests-empty.json")),
    });
    await client.requests(P, { limit: 20, cursor: "MjA", status: "error", tag: "support-bot", model: "gpt-4o" });
    const url = new URL(calls.at(-1)!.url);
    expect(Object.fromEntries(url.searchParams)).toEqual({ limit: "20", cursor: "MjA", status: "error", tag: "support-bot", model: "gpt-4o" });
  });
});

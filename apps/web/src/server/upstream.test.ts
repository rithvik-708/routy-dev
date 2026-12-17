import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { UpstreamUrlError, checkCustomBaseUrl, isPublicAddress, verifyUpstream } from "./upstream";

describe("isPublicAddress (C7)", () => {
  it.each([
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1",
    "100.127.255.255", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fc00::1", "fd12:3456::1",
    "fe80::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "not-an-ip",
  ])("blocks %s", (ip) => expect(isPublicAddress(ip)).toBe(false));

  it.each(["8.8.8.8", "1.1.1.1", "100.63.255.255", "100.128.0.1", "172.32.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8", "::ffff:808:808"])(
    "allows %s",
    (ip) => expect(isPublicAddress(ip)).toBe(true),
  );
});

describe("checkCustomBaseUrl (C7)", () => {
  it("accepts https and strips the trailing slash", () => {
    expect(checkCustomBaseUrl("https://api.example.com/v1/", false)).toBe("https://api.example.com/v1");
    expect(checkCustomBaseUrl(" https://api.example.com:8443/openai ", false)).toBe("https://api.example.com:8443/openai");
  });
  it.each([
    "http://api.example.com/v1",
    "ftp://api.example.com",
    "https://user:pass@api.example.com/v1",
    "https://api.example.com/v1?x=1",
    "https://127.0.0.1/v1",
    "https://[::1]/v1",
    "https://[::ffff:127.0.0.1]/v1",
    "https://[::ffff:169.254.169.254]/latest",
    "https://169.254.169.254/latest",
    "https://10.0.0.5/v1",
    "not a url",
  ])("rejects %s", (url) => expect(() => checkCustomBaseUrl(url, false)).toThrow(UpstreamUrlError));
  it("allows http and private hosts with ROUTY_ALLOW_PRIVATE_UPSTREAMS", () => {
    expect(checkCustomBaseUrl("http://127.0.0.1:4100/fake-provider/v1", true)).toBe("http://127.0.0.1:4100/fake-provider/v1");
  });
});

describe("verifyUpstream", () => {
  async function serve(handler: (auth: string | undefined) => [number, Record<string, string>?]) {
    const seen: { auth?: string; url?: string }[] = [];
    const server = createServer((req, res) => {
      seen.push({ auth: req.headers.authorization, url: req.url });
      const [status, headers] = handler(req.headers.authorization);
      res.writeHead(status, headers);
      res.end("{}");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as AddressInfo).port;
    return { base: `http://127.0.0.1:${port}`, seen, close: () => new Promise((r) => server.close(r)) };
  }

  it("maps 2xx, 401/403 and other statuses; never follows redirects", async () => {
    const s = await serve((auth) => {
      if (auth === "Bearer good") return [200];
      if (auth === "Bearer bad") return [401];
      if (auth === "Bearer forbidden") return [403];
      if (auth === "Bearer moved") return [302, { location: "http://127.0.0.1:1/elsewhere" }];
      return [500];
    });
    const v = (key: string) => verifyUpstream({ url: `${s.base}/v1/models`, headers: { authorization: `Bearer ${key}` } }, { guarded: false });
    expect(await v("good")).toEqual({ kind: "verified" });
    expect(await v("bad")).toEqual({ kind: "rejected", status: 401 });
    expect(await v("forbidden")).toEqual({ kind: "rejected", status: 403 });
    expect(await v("moved")).toEqual({ kind: "unreachable", detail: "302" });
    expect(await v("other")).toEqual({ kind: "unreachable", detail: "500" });
    expect(s.seen.every((x) => x.url === "/v1/models")).toBe(true);
    await s.close();
  });

  it("blocks a hostname that resolves to a private address at connect time", async () => {
    const s = await serve(() => [200]);
    const port = new URL(s.base).port;
    // "localhost" resolves to 127.0.0.1 / ::1: the pinned lookup refuses to connect.
    const r = await verifyUpstream({ url: `http://localhost:${port}/v1/models`, headers: {} }, { guarded: true });
    expect(r).toEqual({ kind: "blocked" });
    expect(s.seen).toHaveLength(0);
    await s.close();
  });

  it("times out", async () => {
    const server = createServer(() => {}); // never answers
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/models`;
    expect(await verifyUpstream({ url, headers: {} }, { guarded: false, timeoutMs: 100 })).toEqual({ kind: "unreachable", detail: "timeout" });
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  });
});

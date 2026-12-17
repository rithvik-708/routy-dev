import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { BlockList, isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

/**
 * Calls to a provider's API on save (C7): the verify request. For custom base URLs the SSRF guard
 * runs at connect time through a pinned DNS lookup, so the address that was checked is the one
 * connected to (no resolve-then-fetch gap). Redirects are never followed; bodies are discarded.
 */

/** Ranges a custom upstream may never resolve to (C7). */
const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], // "this network", incl. unspecified
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, incl. 169.254.169.254 metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, incl. broadcast
] as const) blocked.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [
  ["::", 128], // unspecified
  ["::1", 128], // loopback
  ["64:ff9b::", 96], // NAT64 (IPv4-mapped ::ffff:a.b.c.d is unwrapped and checked as IPv4)
  ["100::", 64], // discard
  ["2001:db8::", 32], // documentation
  ["fc00::", 7], // ULA
  ["fe80::", 10], // link-local
  ["ff00::", 8], // multicast
] as const) blocked.addSubnet(net, prefix, "ipv6");

/** True if `ip` is a public unicast address a custom upstream may use. */
export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !blocked.check(ip, "ipv4");
  if (family === 6) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (mapped) return isPublicAddress(mapped[1]!);
    // The same, in the hex form URL parsing produces: ::ffff:7f00:1 = 127.0.0.1.
    const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
    if (hex) {
      const hi = parseInt(hex[1]!, 16);
      const lo = parseInt(hex[2]!, 16);
      return isPublicAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return !blocked.check(ip, "ipv6");
  }
  return false;
}

export class UpstreamUrlError extends Error {}

/** Static checks on a custom base URL (C7). Returns the normalised URL without a trailing slash. */
export function checkCustomBaseUrl(raw: string, allowPrivate: boolean): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new UpstreamUrlError("Enter a full URL, like https://api.example.com/v1.");
  }
  if (url.protocol !== "https:" && !(allowPrivate && url.protocol === "http:")) {
    throw new UpstreamUrlError("The base URL must start with https://.");
  }
  if (url.username || url.password) throw new UpstreamUrlError("The base URL can't contain a username or password.");
  if (url.search || url.hash) throw new UpstreamUrlError("The base URL can't have a query string or fragment.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!allowPrivate && isIP(host) && !isPublicAddress(host)) {
    throw new UpstreamUrlError("That URL points to a private network address. Use a public https URL.");
  }
  return url.toString().replace(/\/+$/, "");
}

export class BlockedAddressError extends Error {
  readonly code = "ROUTY_BLOCKED_ADDRESS";
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** A `lookup` for net/tls that resolves, checks every address, and hands only checked ones back. */
export function guardedLookup(hostname: string, options: { all?: boolean } | number, cb: LookupCallback): void {
  dnsLookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return cb(err, []);
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      return cb(new BlockedAddressError(`${hostname} resolves to a non-public address`), []);
    }
    const all = typeof options === "object" && options.all;
    if (all) return cb(null, addresses);
    const first = addresses[0]!;
    cb(null, first.address, first.family);
  });
}

const guardedAgent = new Agent({ connect: { lookup: guardedLookup as never }, keepAliveTimeout: 1_000 });
const plainAgent = new Agent({ keepAliveTimeout: 1_000 });

export type VerifyOutcome =
  | { kind: "verified" }
  | { kind: "rejected"; status: number }
  | { kind: "unreachable"; detail: string }
  | { kind: "blocked" };

/**
 * One verify call (C7, 2.5.4): 10 s timeout, the key only in a header, body discarded, no
 * redirects. `guarded` turns on the SSRF lookup (custom base URLs, unless private upstreams are
 * allowed for local development).
 */
export async function verifyUpstream(
  req: { url: string; headers: Record<string, string> },
  opts: { guarded: boolean; timeoutMs?: number },
): Promise<VerifyOutcome> {
  try {
    const res = await undiciFetch(req.url, {
      method: "GET",
      headers: { ...req.headers, accept: "application/json", "user-agent": "routy-dashboard" },
      redirect: "manual",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
      dispatcher: opts.guarded ? guardedAgent : plainAgent,
    });
    await res.body?.cancel().catch(() => {});
    if (res.status >= 200 && res.status < 300) return { kind: "verified" };
    if (res.status === 401 || res.status === 403) return { kind: "rejected", status: res.status };
    return { kind: "unreachable", detail: String(res.status) };
  } catch (e) {
    if (hasCause(e, (c) => c instanceof BlockedAddressError)) return { kind: "blocked" };
    if (hasCause(e, (c) => c instanceof Error && (c.name === "TimeoutError" || c.name === "AbortError"))) {
      return { kind: "unreachable", detail: "timeout" };
    }
    return { kind: "unreachable", detail: "network error" };
  }
}

function hasCause(e: unknown, test: (c: unknown) => boolean): boolean {
  for (let c: unknown = e, i = 0; c && i < 6; c = (c as { cause?: unknown }).cause, i++) if (test(c)) return true;
  return false;
}

/** ROUTY_ALLOW_PRIVATE_UPSTREAMS (C7): dev and tests only. */
export function allowPrivateUpstreams(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ROUTY_ALLOW_PRIVATE_UPSTREAMS === "true";
}

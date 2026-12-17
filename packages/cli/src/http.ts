import { CliError, EXIT, type Io } from "./context";

declare const __VERSION__: string | undefined;
export const VERSION = typeof __VERSION__ === "string" ? __VERSION__ : "0.0.0-dev";

export function userAgent(io: Pick<Io, "platform">): string {
  return `routy-cli/${VERSION} (${io.platform}; node ${process.versions.node})`;
}

export interface HttpResult<T> {
  status: number;
  body: T;
  headers: Headers;
  ms: number;
}

/** One HTTP call. Network failures exit 5; the body is parsed as JSON when it is JSON. */
export async function request<T = unknown>(
  io: Io,
  url: string,
  init: { method?: string; token?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<HttpResult<T>> {
  const headers: Record<string, string> = { "user-agent": userAgent(io), accept: "application/json" };
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const started = Date.now();
  let res: Response;
  try {
    res = await io.fetch(url, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      redirect: "manual",
      signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
    });
  } catch {
    // Never echo the URL's query or any header: only the origin.
    throw new CliError("network_error", `Couldn't reach ${safeOrigin(url)}. Check your connection and try again.`, EXIT.NETWORK);
  }
  const text = await res.text().catch(() => "");
  let body: unknown = text;
  if ((res.headers.get("content-type") ?? "").includes("json")) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: res.status, body: body as T, headers: res.headers, ms: Date.now() - started };
}

function safeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "the server";
  }
}

/** `{error:{code,message}}` → its parts, if the body has that shape. */
export function apiError(body: unknown): { code: string; message: string } | null {
  if (body && typeof body === "object" && "error" in body) {
    const e = (body as { error: unknown }).error;
    if (e && typeof e === "object" && "code" in e) {
      const { code, message } = e as { code: unknown; message: unknown };
      return { code: String(code), message: typeof message === "string" ? message : String(code) };
    }
  }
  return null;
}

/** Turns a non-2xx response from the dashboard's CLI API into the right exit code. */
export function failure(r: HttpResult<unknown>): CliError {
  const e = apiError(r.body);
  if (r.status === 401) return new CliError(e?.code ?? "unauthorized", e?.message ?? "Not logged in, or the CLI token expired. Run `routy login`.", EXIT.AUTH);
  if (r.status >= 500) return new CliError(e?.code ?? "server_error", e?.message ?? `The server returned ${r.status}. Try again in a minute.`, EXIT.SERVER);
  return new CliError(e?.code ?? `http_${r.status}`, e?.message ?? `The server returned ${r.status}.`, EXIT.ERROR);
}

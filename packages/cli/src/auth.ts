import { CliError, EXIT, type Io, type Out } from "./context";
import type { PendingLogin, Store } from "./config";
import { failure, request } from "./http";
import type { Origins } from "./origins";

const CLI_TOKEN_RE = /^rty_cli_[0-9A-Za-z]{40}$/;

export interface LoginOptions {
  /** When to give up waiting (epoch ms). */
  deadline: number;
  noWait: boolean;
  noBrowser: boolean;
}

/** A logged-in client for the dashboard's CLI API. */
export class Session {
  constructor(
    readonly io: Io,
    readonly origins: Origins,
    private readonly token: string,
    readonly email: string | null,
  ) {}

  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await request<T>(this.io, `${this.origins.app}${path}`, { method, token: this.token, body });
    if (r.status < 200 || r.status >= 300) throw failure(r);
    return r.body;
  }
  get<T>(path: string) {
    return this.call<T>("GET", path);
  }
  post<T>(path: string, body: unknown = {}) {
    return this.call<T>("POST", path, body);
  }
  delete<T>(path: string) {
    return this.call<T>("DELETE", path);
  }
}

/** The token to use without logging in: `ROUTY_CLI_TOKEN`, else the credentials file for this dashboard. */
export function existingSession(io: Io, store: Store, origins: Origins): Session | null {
  const fromEnv = io.env.ROUTY_CLI_TOKEN?.trim();
  if (fromEnv) {
    if (!CLI_TOKEN_RE.test(fromEnv)) throw new CliError("bad_token", "ROUTY_CLI_TOKEN isn't a Routy CLI token (rty_cli_…).", EXIT.AUTH);
    return new Session(io, origins, fromEnv, null);
  }
  const c = store.readCredentials();
  if (c && c.app_origin === origins.app && CLI_TOKEN_RE.test(c.token)) return new Session(io, origins, c.token, c.email);
  return null;
}

/** Can we open a browser here? Not over SSH, and not on Linux without a display. */
function canOpenBrowser(io: Io): boolean {
  if (io.env.SSH_CONNECTION || io.env.SSH_TTY || io.env.SSH_CLIENT) return false;
  if (io.platform === "linux" && !io.env.DISPLAY && !io.env.WAYLAND_DISPLAY) return false;
  return true;
}

function approveText(p: PendingLogin): string {
  return `Approve this computer in your browser:\n  ${p.verification_uri_complete}\n  Code: ${p.user_code}`;
}

function waitingError(p: PendingLogin): CliError {
  return new CliError(
    "approval_pending",
    `Waiting for you to approve this computer. Open ${p.verification_uri_complete}, check the code ${p.user_code}, click Approve, then run the same command again.`,
    EXIT.WAITING,
  );
}

async function startLogin(io: Io, out: Out, store: Store, origins: Origins, noBrowser: boolean): Promise<PendingLogin> {
  const r = await request<{
    device_code: string;
    user_code: string;
    verification_uri_complete: string;
    expires_in: number;
    interval: number;
  }>(io, `${origins.app}/api/cli/device/start`, { body: { client_name: `routy-cli on ${io.hostname}`.slice(0, 80) } });
  if (r.status !== 200) throw failure(r);
  const p: PendingLogin = {
    app_origin: origins.app,
    device_code: r.body.device_code,
    user_code: r.body.user_code,
    verification_uri_complete: r.body.verification_uri_complete,
    interval: r.body.interval || 5,
    expires_at: new Date(io.now().getTime() + r.body.expires_in * 1000).toISOString(),
  };
  store.writePending(p);
  out.info(approveText(p));
  if (!noBrowser && canOpenBrowser(io) && io.openBrowser(p.verification_uri_complete)) out.info("(Opened your browser.)");
  return p;
}

type PollResult = { done: true; token: string; email: string } | { done: false; error: string };

async function pollOnce(io: Io, origins: Origins, p: PendingLogin): Promise<PollResult> {
  const r = await request<{ access_token?: string; user?: { email?: string }; error?: unknown }>(io, `${origins.app}/api/cli/device/token`, {
    body: { device_code: p.device_code },
  });
  if (r.status === 200 && typeof r.body.access_token === "string") return { done: true, token: r.body.access_token, email: String(r.body.user?.email ?? "") };
  if (r.status === 400 && typeof r.body.error === "string") return { done: false, error: r.body.error };
  throw failure(r);
}

/**
 * Logs in with the device flow (2.12.2), resuming `pending-login.json` when there is one.
 * Waits until `deadline`, then exits 7 (safe to re-run); `noWait` polls once.
 */
export async function login(io: Io, out: Out, store: Store, origins: Origins, opts: LoginOptions): Promise<Session> {
  let p = store.readPending();
  const usable = p && p.app_origin === origins.app && Date.parse(p.expires_at) > io.now().getTime();
  if (usable) out.info(approveText(p!));
  else p = await startLogin(io, out, store, origins, opts.noBrowser);
  let pending = p!;
  let interval = pending.interval;
  let first = usable;

  for (;;) {
    if (!first) {
      if (opts.noWait || io.now().getTime() + interval * 1000 > opts.deadline) throw waitingError(pending);
      await io.sleep(interval * 1000);
    }
    first = false;
    const r = await pollOnce(io, origins, pending);
    if (r.done) {
      store.deletePending();
      store.writeCredentials({ app_origin: origins.app, token: r.token, email: r.email, created_at: io.now().toISOString() });
      out.info(`Logged in as ${r.email}.`);
      return new Session(io, origins, r.token, r.email);
    }
    if (r.error === "slow_down") interval += 5;
    else if (r.error === "access_denied") {
      store.deletePending();
      throw new CliError("access_denied", "The login was denied in the browser. Run the command again to start over.", EXIT.DENIED);
    } else if (r.error === "expired_token") {
      store.deletePending();
      if (opts.noWait || io.now().getTime() >= opts.deadline) {
        throw new CliError("expired_token", "The login code expired before it was approved. Run the command again for a new code.", EXIT.DENIED);
      }
      pending = await startLogin(io, out, store, origins, opts.noBrowser);
      interval = pending.interval;
    } else if (r.error !== "authorization_pending") {
      throw new CliError(r.error, `Login failed (${r.error}).`, EXIT.ERROR);
    }
  }
}

/** A session for commands that need one: the saved token, else the device flow. */
export async function requireSession(io: Io, out: Out, store: Store, origins: Origins, opts: LoginOptions): Promise<Session> {
  return existingSession(io, store, origins) ?? login(io, out, store, origins, opts);
}

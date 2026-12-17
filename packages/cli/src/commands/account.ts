import { existingSession, login } from "../auth";
import { bool } from "../args";
import type { Ctx } from "../common";
import { CliError, EXIT } from "../context";
import { request } from "../http";

export async function loginCmd(ctx: Ctx) {
  const origins = await ctx.origins();
  // Already logged in with a token that still works: nothing to approve.
  const current = existingSession(ctx.io, ctx.store, origins);
  if (current && !ctx.store.readPending()) {
    try {
      const me = await current.get<{ user: { email: string } }>("/api/cli/me");
      ctx.out.result({ logged_in: true, email: me.user.email, app_origin: origins.app }, `Already logged in as ${me.user.email}.`);
      return;
    } catch (e) {
      if (!(e instanceof CliError) || e.exitCode !== EXIT.AUTH) throw e;
    }
  }
  const s = await login(ctx.io, ctx.out, ctx.store, origins, {
    deadline: ctx.deadline,
    noWait: bool(ctx.p, "no-wait"),
    noBrowser: bool(ctx.p, "no-browser"),
  });
  ctx.out.result({ logged_in: true, email: s.email, app_origin: origins.app });
}

export async function logoutCmd(ctx: Ctx) {
  const origins = await ctx.origins();
  const creds = ctx.store.readCredentials();
  let revoked = false;
  if (creds && creds.app_origin === origins.app) {
    // Revoke on the server; a token that's already invalid is fine.
    const r = await request(ctx.io, `${origins.app}/api/cli/logout`, { method: "POST", token: creds.token, body: {} }).catch(() => null);
    revoked = !!r && r.status >= 200 && r.status < 300;
  }
  ctx.store.deleteCredentials();
  ctx.store.deletePending();
  if (ctx.io.env.ROUTY_CLI_TOKEN) ctx.out.warn("routy: ROUTY_CLI_TOKEN is set; unset it to log out fully.");
  ctx.out.result({ logged_out: true, token_revoked: revoked }, creds ? "Logged out." : "You weren't logged in.");
}

export async function whoamiCmd(ctx: Ctx) {
  const origins = await ctx.origins();
  const s = existingSession(ctx.io, ctx.store, origins);
  if (!s) throw new CliError("not_logged_in", "Not logged in. Run `routy login`.", EXIT.AUTH);
  const me = await s.get<{ user: { id: string; email: string }; org: { id: string; name: string; effective_plan: string; trial_ends_at: string | null } }>("/api/cli/me");
  const trial = me.org.trial_ends_at && Date.parse(me.org.trial_ends_at) > ctx.io.now().getTime() ? `, trial until ${me.org.trial_ends_at.slice(0, 10)}` : "";
  ctx.out.result(
    { email: me.user.email, org: me.org.name, plan: me.org.effective_plan, trial_ends_at: me.org.trial_ends_at, app_origin: origins.app },
    `${me.user.email}\nOrg: ${me.org.name} (${me.org.effective_plan}${trial})\nDashboard: ${origins.app}`,
  );
}

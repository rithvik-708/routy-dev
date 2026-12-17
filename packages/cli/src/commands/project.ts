import { bool, str } from "../args";
import { environmentFlag, pickProject, type Ctx } from "../common";
import { CliError, EXIT, usage } from "../context";
import { readVars } from "../envfile";

const PROVIDERS = ["openai", "anthropic", "google", "groq", "deepinfra", "together", "openrouter", "nvidia-nim"] as const;

export async function statusCmd(ctx: Ctx) {
  const s = await ctx.session();
  const project = await pickProject(ctx, s);
  const env = environmentFlag(ctx.p);
  const st = await s.get<{
    environment: { name: string; mode: string };
    usage: { requests: number; limit: number | null; state: string; cost_usd: string | number; resets_at: string } | null;
  }>(`/api/cli/projects/${project.id}/status?environment=${env}`);
  const u = st.usage;
  ctx.out.result(
    { project: project.slug, environment: st.environment.name, mode: st.environment.mode, usage: u },
    [
      `${project.slug}/${st.environment.name}: mode ${st.environment.mode}`,
      u
        ? `Today (UTC): ${u.requests} requests${u.limit === null ? "" : ` of ${u.limit}`}, $${u.cost_usd} at list prices, limit state ${u.state}`
        : "Usage data is temporarily unavailable.",
    ].join("\n"),
  );
}

export async function providersCmd(ctx: Ctx) {
  const [sub, providerArg] = ctx.p.positionals.slice(1);
  const s = await ctx.session();
  const project = await pickProject(ctx, s);
  if (!sub || sub === "list") {
    ctx.out.result(
      { project: project.slug, providers: project.providers },
      project.providers.length
        ? project.providers.map((p) => `${p.slug.padEnd(14)} ${p.provider.padEnd(11)} ${p.scope.padEnd(12)} ••••${p.last4}  ${p.status}`).join("\n")
        : `No providers yet. Add one: routy providers add <provider> --from-env <VAR>`,
    );
    return;
  }
  if (sub !== "add") throw usage("Usage: routy providers list|add <provider> --from-env <VAR> [--scope <env>]");
  if (!providerArg || !(PROVIDERS as readonly string[]).includes(providerArg)) throw usage(`Pass the provider: ${PROVIDERS.join(", ")}.`);
  const varName = str(ctx.p, "from-env");
  if (!varName) throw usage("Pass --from-env <VAR>: the variable in your env file that holds the key. Keys are never typed into the terminal.");
  const file = ctx.envFile();
  const value = readVars(ctx.readText(file) ?? "").get(varName);
  if (!value) throw new CliError("key_not_found", `${varName} isn't set in ${ctx.rel(file)}.`, EXIT.ERROR);
  if (value.startsWith("rty_")) throw usage(`${varName} holds a Routy key, not a provider key.`);
  const scope = str(ctx.p, "scope") ?? "all";
  if (!["all", "production", "staging", "development"].includes(scope)) throw usage("--scope must be all, production, staging or development.");
  const r = await s.post<{ slug: string; last4: string; verified: boolean; verify_error?: string }>(`/api/cli/projects/${project.id}/providers`, {
    provider: providerArg,
    api_key: value,
    scope,
    force: bool(ctx.p, "yes"),
  });
  ctx.out.result(
    { project: project.slug, provider: r.slug, last4: r.last4, verified: r.verified, verify_error: r.verify_error ?? null },
    `Saved ${r.slug} key ••••${r.last4} to ${project.slug}${r.verified ? " (verified ✓)" : r.verify_error ? ` (not verified: ${r.verify_error})` : " (not verified)"}.`,
  );
}

export async function openCmd(ctx: Ctx) {
  const origins = await ctx.origins();
  let url = `${origins.app}/projects`;
  const slug = str(ctx.p, "project");
  if (slug) url = `${origins.app}/p/${encodeURIComponent(slug)}`;
  else {
    const s = await ctx.session();
    url = `${origins.app}/p/${(await pickProject(ctx, s)).slug}`;
  }
  const opened = !bool(ctx.p, "no-browser") && ctx.io.openBrowser(url);
  ctx.out.result({ url, opened }, opened ? `Opened ${url}` : url);
}

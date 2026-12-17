import { bool, str } from "../args";
import { environmentFlag, pickProject, today, type Ctx } from "../common";
import { CliError, confirm, EXIT, usage } from "../context";
import { applyRoutyVars } from "../envfile";

interface KeyRow {
  id: string;
  name: string;
  environment: string;
  display_prefix: string;
  created_at: string;
  created_via: string;
}

export async function keysCmd(ctx: Ctx) {
  const [sub, target] = ctx.p.positionals.slice(1);
  const s = await ctx.session();
  const project = await pickProject(ctx, s);
  const base = `/api/cli/projects/${project.id}/keys`;

  if (!sub || sub === "list") {
    const { keys } = await s.get<{ keys: KeyRow[] }>(base);
    ctx.out.result(
      { project: project.slug, keys: keys.map((k) => ({ id: k.id, name: k.name, environment: k.environment, key_prefix: k.display_prefix, created_at: k.created_at })) },
      keys.length ? keys.map((k) => `${k.display_prefix}••••  ${k.environment.padEnd(11)} ${k.name}  (${k.id})`).join("\n") : "No active keys.",
    );
    return;
  }

  if (sub === "create") {
    const env = environmentFlag(ctx.p, null);
    const writeEnv = str(ctx.p, "write-env");
    // The key goes to a file unless a person is looking at a terminal (2.12.4).
    if (!writeEnv && !ctx.interactive) throw usage("Pass --write-env <file>: with --json or without a terminal the key is written to a file, never printed.");
    const k = await s.post<{ id: string; key: string; display_prefix: string; environment: string; name: string }>(base, {
      environment: env,
      ...(str(ctx.p, "name") ? { name: str(ctx.p, "name") } : {}),
    });
    if (writeEnv) {
      const path = ctx.path(writeEnv);
      const origins = await ctx.origins();
      const { text } = applyRoutyVars(ctx.readText(path) ?? "", { OPENAI_BASE_URL: `${origins.api}/v1`, OPENAI_API_KEY: k.key }, today(ctx.io));
      ctx.writeText(path, text);
      ctx.out.result(
        { id: k.id, name: k.name, environment: k.environment, key_prefix: k.display_prefix, env_file: ctx.rel(path) },
        `Created ${k.display_prefix}•••• (${k.environment}) and wrote it to ${ctx.rel(path)}.`,
      );
    } else {
      ctx.out.result(null, `${k.key}\n\nThis is your ${k.environment} key. Copy it now: you won't see it again.`);
    }
    return;
  }

  if (sub === "revoke") {
    if (!target) throw usage("Usage: routy keys revoke <id-or-prefix>");
    const { keys } = await s.get<{ keys: KeyRow[] }>(base);
    const t = target.replace(/•+$/, "");
    const matches = keys.filter((k) => k.id === t || k.display_prefix === t || (t.length >= 8 && k.display_prefix.startsWith(t)));
    if (matches.length === 0) throw new CliError("key_not_found", `No active key matches "${t}". See routy keys list.`, EXIT.ERROR);
    if (matches.length > 1) throw usage(`"${t}" matches ${matches.length} keys; pass the id.`);
    const k = matches[0]!;
    if (!bool(ctx.p, "yes")) {
      if (!ctx.interactive) throw usage("Pass --yes to revoke without asking.");
      if (!(await confirm(ctx.io, `Revoke ${k.display_prefix}•••• (${k.environment}, ${k.name})? Apps using it get 401 within a minute.`, false))) {
        throw new CliError("cancelled", "Cancelled.", EXIT.ERROR);
      }
    }
    await s.delete(`${base}/${k.id}`);
    ctx.out.result({ revoked: true, id: k.id, key_prefix: k.display_prefix }, `Revoked ${k.display_prefix}••••.`);
    return;
  }
  throw usage("Usage: routy keys list|create --env <env> [--name <n>] [--write-env <file>]|revoke <id-or-prefix>");
}

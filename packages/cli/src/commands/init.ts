import { appendFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { bool, str } from "../args";
import type { Session } from "../auth";
import { API_KEY_RE, chooseProject, ENV_SHORT, environmentFlag, keyPrefix, listProjects, today, type Ctx, type EnvironmentName, type Project } from "../common";
import { CliError, confirm, EXIT, usage } from "../context";
import { applyRoutyVars, readVars } from "../envfile";
import { request } from "../http";
import { scanRepo, type Finding } from "../scan";

const PROVIDER_NAMES: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google Gemini",
  groq: "Groq",
  deepinfra: "DeepInfra",
  together: "Together",
  openrouter: "OpenRouter",
  "nvidia-nim": "NVIDIA NIM",
};
const DEFAULT_KEY_VARS: [string, string][] = [
  ["OPENAI_API_KEY", "openai"],
  ["ANTHROPIC_API_KEY", "anthropic"],
  ["GEMINI_API_KEY", "google"],
  ["GOOGLE_API_KEY", "google"],
];

/** Which provider a key belongs to: from the variable's name, else the key's prefix. */
export function inferProvider(varName: string, value: string): string | null {
  const n = varName.toUpperCase();
  const byName: [RegExp, string][] = [
    [/ANTHROPIC|CLAUDE/, "anthropic"],
    [/OPENROUTER/, "openrouter"],
    [/GEMINI|GOOGLE/, "google"],
    [/GROQ/, "groq"],
    [/DEEPINFRA/, "deepinfra"],
    [/TOGETHER/, "together"],
    [/NVIDIA|NIM/, "nvidia-nim"],
    [/OPENAI/, "openai"],
  ];
  for (const [re, id] of byName) if (re.test(n)) return id;
  if (value.startsWith("sk-ant-")) return "anthropic";
  if (value.startsWith("sk-or-")) return "openrouter";
  if (value.startsWith("gsk_")) return "groq";
  if (value.startsWith("nvapi-")) return "nvidia-nim";
  if (value.startsWith("AIza")) return "google";
  if (value.startsWith("sk-")) return "openai";
  return null;
}

const hasProviderFor = (p: Project, env: EnvironmentName) => p.providers.some((c) => c.status === "active" && (c.scope === "all" || c.scope === env));

/** Step 2: the project. */
async function chooseOrCreate(ctx: Ctx, s: Session): Promise<{ project: Project; created: boolean }> {
  const all = await listProjects(s);
  const slug = str(ctx.p, "project");
  const newName = str(ctx.p, "new-project");
  if (slug) {
    const found = all.find((x) => x.slug === slug);
    if (!found) throw new CliError("project_not_found", `No project "${slug}". Your projects: ${all.map((x) => x.slug).join(", ") || "none"}.`, EXIT.ERROR);
    return { project: found, created: false };
  }
  if (!newName) {
    if (all.length === 1) return { project: all[0]!, created: false };
    if (all.length > 1) {
      if (!ctx.interactive || bool(ctx.p, "yes")) throw usage(`Pass --project <slug>. Your projects: ${all.map((x) => x.slug).join(", ")}.`);
      return { project: await chooseProject(ctx, all), created: false };
    }
  }
  const name = (newName ?? basename(ctx.io.cwd)).slice(0, 80) || "my-app";
  const project = await s.post<Project>("/api/cli/projects", { name });
  ctx.out.info(`Created project ${project.slug}.`);
  return { project, created: true };
}

/** Step 4: make sure the project can call a provider for this environment. */
async function ensureProvider(ctx: Ctx, s: Session, project: Project, env: EnvironmentName, envVars: Map<string, string>): Promise<Project> {
  if (hasProviderFor(project, env)) return project;
  const app = (await ctx.origins()).app;
  const given = str(ctx.p, "provider-key-env");
  const candidates: [string, string | null][] = given ? [[given, null]] : DEFAULT_KEY_VARS;
  for (const [varName, presetId] of candidates) {
    const value = envVars.get(varName);
    // Only the env file, never process.env: inside an AI agent that may be the agent's own key.
    if (!value || value.startsWith("rty_")) continue;
    const provider = presetId ?? inferProvider(varName, value);
    if (!provider) throw usage(`Can't tell which provider ${varName} is for. Add it at ${app}/p/${project.slug}/providers.`);
    const name = PROVIDER_NAMES[provider] ?? provider;
    const question = `Save your ${name} key (…${value.slice(-4)}) to Routy project ${project.slug}? It's encrypted and used only to call ${name} for you.`;
    if (!bool(ctx.p, "yes")) {
      if (!ctx.interactive) throw usage(`Found ${varName} in your env file. Re-run with --yes to save it to Routy, or add a key at ${app}/p/${project.slug}/providers.`);
      if (!(await confirm(ctx.io, question, true))) break;
    }
    let force = false;
    for (;;) {
      try {
        const r = await s.post<{ slug: string; last4: string; verified: boolean }>(`/api/cli/projects/${project.id}/providers`, { provider, api_key: value, scope: "all", force });
        ctx.out.info(`Saved ${name} key ••••${r.last4}${r.verified ? " (verified ✓)" : " (not verified)"}.`);
        break;
      } catch (e) {
        if (e instanceof CliError && e.code === "provider_unreachable" && !force && ctx.interactive && (await confirm(ctx.io, `${e.message} Save anyway?`, false))) {
          force = true;
          continue;
        }
        throw e;
      }
    }
    return (await listProjects(s)).find((x) => x.id === project.id) ?? project;
  }

  // No key in the env file: the user adds one in the browser; poll until --wait runs out.
  const url = `${app}/p/${project.slug}/providers`;
  const message = `Add a provider key at ${url}, then run this command again.`;
  ctx.out.info(message);
  for (;;) {
    if (ctx.io.now().getTime() + 5000 > ctx.deadline) throw new CliError("provider_key_needed", message, EXIT.WAITING);
    await ctx.io.sleep(5000);
    const fresh = (await listProjects(s)).find((x) => x.id === project.id);
    if (fresh && hasProviderFor(fresh, env)) {
      ctx.out.info("Provider key found.");
      return fresh;
    }
  }
}

/** Step 6b: make sure git ignores the env file. Returns true if `.gitignore` changed. */
function ensureIgnored(ctx: Ctx, envFile: string): boolean {
  const dir = dirname(envFile);
  const check = ctx.io.run("git", ["check-ignore", "-q", basename(envFile)], dir);
  if (check.code === 0) return false;
  const root = ctx.io.run("git", ["rev-parse", "--show-toplevel"], dir);
  const base = root.code === 0 && root.stdout.trim() ? root.stdout.trim() : ctx.io.cwd;
  const gitignore = join(base, ".gitignore");
  const entry = `/${relative(base, envFile).split("\\").join("/")}`;
  const current = ctx.readText(gitignore);
  if (check.code !== 1 && current !== null) {
    // Not a git repo (or no git): look for the entry ourselves.
    const lines = current.split(/\r?\n/).map((l) => l.trim());
    if (lines.includes(entry) || lines.includes(entry.slice(1))) return false;
  }
  if (current === null) writeFileSync(gitignore, `${entry}\n`);
  else {
    const eol = current.includes("\r\n") ? "\r\n" : "\n";
    appendFileSync(gitignore, `${current === "" || current.endsWith("\n") ? "" : eol}${entry}${eol}`);
  }
  return true;
}

export async function initCmd(ctx: Ctx) {
  const env = environmentFlag(ctx.p);
  if (str(ctx.p, "project") && str(ctx.p, "new-project")) throw usage("Pass --project or --new-project, not both.");
  const origins = await ctx.origins();

  // 1. Logged in (resumes a pending login; exits 7 if approval is still pending).
  const s = await ctx.session();

  // 2–3. Project and environment.
  let { project } = await chooseOrCreate(ctx, s);
  ctx.out.info(`Project ${project.slug}, environment ${env}.`);

  // 4. Provider.
  const envFile = ctx.envFile();
  const envText = ctx.readText(envFile);
  const envVars = readVars(envText ?? "");
  project = await ensureProvider(ctx, s, project, env, envVars);

  // 5. Key: reuse the env file's key if it is this project's, for this environment, and still accepted.
  let key: string | null = null;
  let keyReused = false;
  const existing = envVars.get("OPENAI_API_KEY");
  if (!bool(ctx.p, "new-key") && existing && API_KEY_RE.test(existing) && existing.startsWith(`rty_${ENV_SHORT[env]}_`)) {
    const { keys } = await s.get<{ keys: { display_prefix: string }[] }>(`/api/cli/projects/${project.id}/keys`);
    if (keys.some((k) => k.display_prefix === keyPrefix(existing))) {
      const r = await request(ctx.io, `${origins.api}/v1/models`, { token: existing });
      if (r.status === 200) {
        key = existing;
        keyReused = true;
      }
    }
  }
  if (!key) {
    const host = ctx.io.hostname.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "cli";
    const k = await s.post<{ key: string }>(`/api/cli/projects/${project.id}/keys`, { environment: env, name: `${host}-${today(ctx.io).replaceAll("-", "")}` });
    key = k.key;
  }

  // 7 (run before 6 so it can tell whether an Anthropic SDK is used).
  const scan = bool(ctx.p, "no-scan") ? null : scanRepo(ctx.io, ctx.io.cwd, bool(ctx.p, "fix"), (path, text) => writeFileSync(path, text));
  const wantsAnthropic = project.providers.some((c) => c.provider === "anthropic" && c.status === "active") || !!scan?.anthropicSdk;

  // 6. Env file.
  const vars: Record<string, string> = { OPENAI_BASE_URL: `${origins.api}/v1`, OPENAI_API_KEY: key };
  if (wantsAnthropic) Object.assign(vars, { ANTHROPIC_BASE_URL: origins.api, ANTHROPIC_API_KEY: key });
  const created = envText === null;
  const { text, written } = applyRoutyVars(envText ?? "", vars, today(ctx.io));
  if (text !== envText) ctx.writeText(envFile, text);
  ctx.out.info(`${created ? "Created" : "Updated"} ${ctx.rel(envFile)}: ${written.join(", ")}.`);
  const gitignoreUpdated = ensureIgnored(ctx, envFile);
  if (gitignoreUpdated) ctx.out.info(`Added ${ctx.rel(envFile)} to .gitignore.`);

  // 7. Report the scan.
  const changes: Finding[] = (scan?.findings ?? []).filter((f) => f.verdict !== "ok");
  if (scan) {
    if (changes.length === 0) ctx.out.info("No code changes needed: your SDK clients read the env vars.");
    else {
      ctx.out.info("CODE CHANGES NEEDED");
      for (const c of changes) ctx.out.info(`  ${c.file}:${c.line}  ${c.finding}\n    ${c.auto_fixed ? "Fixed: " : ""}${c.suggestion}`);
    }
  }

  // 8. Test without provider cost.
  const models = await request<{ data?: unknown[] }>(ctx.io, `${origins.api}/v1/models`, { token: key });
  if (models.status !== 200) {
    throw new CliError(
      "test_failed",
      `Routy didn't accept the new key yet (GET /v1/models → ${models.status}). Wait a few seconds and run \`routy init\` again: it reuses the key.`,
      models.status >= 500 ? EXIT.SERVER : EXIT.ERROR,
    );
  }
  const available = Array.isArray(models.body.data) ? models.body.data.length : 0;
  ctx.out.info(`${available} models available. Routy is set up for ${project.slug}/${env}. Try: routy test`);

  // 9. Next steps.
  ctx.out.info(`Restart your app. Then open ${origins.app}/p/${project.slug} to watch requests arrive.`);
  ctx.out.result({
    project: project.slug,
    environment: env,
    key_prefix: keyPrefix(key),
    key_reused: keyReused,
    env_file: ctx.rel(envFile),
    env_vars_written: written,
    gitignore_updated: gitignoreUpdated,
    code_changes: changes.map(({ file, line, finding, suggestion, auto_fixed }) => ({ file, line, finding, suggestion, auto_fixed })),
    models_available: available,
  });
}


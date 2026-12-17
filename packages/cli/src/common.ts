import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative } from "node:path";
import { bool, str, type Parsed } from "./args";
import { requireSession, type Session } from "./auth";
import { store, type Store } from "./config";
import { CliError, EXIT, usage, waitSeconds, type Io, type Out } from "./context";
import { resolveOrigins, type Origins } from "./origins";

export const ENVIRONMENTS = ["production", "staging", "development"] as const;
export type EnvironmentName = (typeof ENVIRONMENTS)[number];
export const ENV_SHORT: Record<EnvironmentName, string> = { production: "prod", staging: "stg", development: "dev" };
export const API_KEY_RE = /^rty_(prod|stg|dev)_[0-9A-Za-z]{32}$/;

export interface Project {
  id: string;
  slug: string;
  name: string;
  environments: { id: string; name: EnvironmentName; mode: string }[];
  providers: { slug: string; provider: string; scope: string; last4: string; status: string }[];
}

/** Everything a command needs. Origins and the session are resolved on first use. */
export class Ctx {
  readonly store: Store;
  readonly deadline: number;
  private originsP?: Promise<Origins>;
  private sessionP?: Promise<Session>;

  constructor(
    readonly io: Io,
    readonly out: Out,
    readonly p: Parsed,
  ) {
    this.store = store(io);
    this.deadline = io.now().getTime() + waitSeconds(str(p, "wait"), out.json, io) * 1000;
  }

  origins(): Promise<Origins> {
    return (this.originsP ??= resolveOrigins(this.io, this.p, this.out));
  }

  async session(): Promise<Session> {
    return (this.sessionP ??= (async () =>
      requireSession(this.io, this.out, this.store, await this.origins(), {
        deadline: this.deadline,
        noWait: bool(this.p, "no-wait"),
        noBrowser: bool(this.p, "no-browser"),
      }))());
  }

  /** Interactive only when both ends are a terminal and the output isn't JSON for an agent. */
  get interactive(): boolean {
    return this.io.stdinIsTTY && this.io.stdoutIsTTY && !this.out.json;
  }

  path(p: string): string {
    return isAbsolute(p) ? p : join(this.io.cwd, p);
  }
  rel(p: string): string {
    return relative(this.io.cwd, p) || basename(p);
  }

  /** `--env-file`, else `.env.local` if it exists (Next.js), else `.env`. */
  envFile(): string {
    const given = str(this.p, "env-file");
    if (given) return this.path(given);
    const local = join(this.io.cwd, ".env.local");
    return existsSync(local) ? local : join(this.io.cwd, ".env");
  }

  readText(path: string): string | null {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return null;
    }
  }
  writeText(path: string, text: string) {
    writeFileSync(path, text);
  }
}

export function environmentFlag(p: Parsed, fallback: EnvironmentName | null = "development"): EnvironmentName {
  const e = str(p, "env") ?? fallback;
  if (e === null) throw usage("Pass --env production|staging|development.");
  if (!(ENVIRONMENTS as readonly string[]).includes(e)) throw usage("--env must be production, staging or development.");
  return e as EnvironmentName;
}

export const listProjects = async (s: Session) => (await s.get<{ projects: Project[] }>("/api/cli/projects")).projects;

/** `--project <slug>`, else the only project; several → ask on a terminal, else exit 2. */
export async function pickProject(ctx: Ctx, s: Session, projects?: Project[]): Promise<Project> {
  const all = projects ?? (await listProjects(s));
  const slug = str(ctx.p, "project");
  if (slug) {
    const found = all.find((x) => x.slug === slug);
    if (!found) throw new CliError("project_not_found", `No project "${slug}". Your projects: ${all.map((x) => x.slug).join(", ") || "none"}.`, EXIT.ERROR);
    return found;
  }
  if (all.length === 1) return all[0]!;
  if (all.length === 0) throw new CliError("no_project", "You have no projects yet. Run `routy init` to create one.", EXIT.ERROR);
  if (!ctx.interactive || bool(ctx.p, "yes")) throw usage(`Pass --project <slug>. Your projects: ${all.map((x) => x.slug).join(", ")}.`);
  return chooseProject(ctx, all);
}

export async function chooseProject(ctx: Ctx, all: Project[]): Promise<Project> {
  ctx.out.info("Which project?");
  all.forEach((x, i) => ctx.out.info(`  ${i + 1}. ${x.slug} (${x.name})`));
  const a = Number((await ctx.io.ask(`Number [1-${all.length}]: `)).trim());
  const chosen = all[a - 1];
  if (!Number.isInteger(a) || !chosen) throw usage("Pick one of the numbers shown, or pass --project <slug>.");
  return chosen;
}

/** `rty_dev_Ab3x`: the part of a Routy key that is safe to show. */
export function keyPrefix(key: string): string {
  const second = key.indexOf("_", key.indexOf("_") + 1);
  return key.slice(0, second + 1 + 4);
}

export function today(io: Io): string {
  return io.now().toISOString().slice(0, 10);
}

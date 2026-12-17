import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * One postgres.js pool per instance, `max 3` (contract C4.1 connection budget), as role
 * `routy_dashboard` through the Supavisor session-mode URL. The role's default
 * search_path is `control` (C4.1).
 */
const POOL_MAX = 3;
const STATEMENT_TIMEOUT_MS = Number(process.env.DATABASE_STATEMENT_TIMEOUT_MS ?? 10_000);

type Db = ReturnType<typeof createDb>;

const UNIT_MS: Record<string, number> = { us: 0.001, ms: 1, s: 1000, min: 60_000, h: 3_600_000, d: 86_400_000 };

/** Parses Postgres' `show` output for a duration ("0", "500ms", "10s", "1min"). */
export function parseDurationMs(value: string): number | null {
  const m = /^(\d+(?:\.\d+)?)\s*(us|ms|s|min|h|d)?$/.exec(value.trim());
  if (!m) return null;
  return Number(m[1]) * UNIT_MS[m[2] ?? "ms"]!;
}

function createDb(url: string) {
  const client = postgres(url, {
    max: POOL_MAX,
    connection: { statement_timeout: STATEMENT_TIMEOUT_MS, application_name: "routy-web" },
    onnotice: () => {},
  });
  return { client, db: drizzle(client, { schema }) };
}

const globalForDb = globalThis as unknown as { __routyDb?: Db };

function instance(): Db {
  if (!globalForDb.__routyDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    // Reused across hot reloads in development so they don't leak pools.
    globalForDb.__routyDb = createDb(url);
  }
  return globalForDb.__routyDb;
}

export function getDb() {
  return instance().db;
}

/**
 * Startup check (C4.1): the pooler must pass our settings through. Fails with a clear
 * message instead of letting queries run in the wrong schema or without a timeout.
 */
export async function verifyDatabaseSettings(): Promise<void> {
  const { client } = instance();
  const [sp] = await client<{ search_path: string }[]>`show search_path`;
  const [st] = await client<{ statement_timeout: string }[]>`show statement_timeout`;
  const [me] = await client<{ current_user: string }[]>`select current_user`;
  const problems: string[] = [];
  if (sp?.search_path !== "control") {
    problems.push(
      `search_path is "${sp?.search_path}", expected "control" (run C4.1: alter role routy_dashboard set search_path = control)`,
    );
  }
  const got = st?.statement_timeout ?? "";
  if (parseDurationMs(got) !== STATEMENT_TIMEOUT_MS) {
    problems.push(
      `statement_timeout is "${got}", expected ${STATEMENT_TIMEOUT_MS}ms; the pooler may not pass it through (fallback: alter role routy_dashboard set statement_timeout = '${STATEMENT_TIMEOUT_MS}ms')`,
    );
  }
  if (me?.current_user !== "routy_dashboard") {
    problems.push(`connected as "${me?.current_user}", expected routy_dashboard`);
  }
  if (problems.length) throw new Error(`Database settings check failed:\n- ${problems.join("\n- ")}`);
}

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Sql } from "postgres";

/**
 * Guards for the `control` schema (contract C4.2, dashboard spec 2.2). Used by
 * `pnpm db:check` in CI and by the integration tests. No `server-only` here: runs in Node.
 */

/** Statements a generated migration must never contain: they'd undo RLS or the gateway's access. */
const FORBIDDEN = [/disable\s+row\s+level\s+security/i, /drop\s+policy/i, /drop\s+view/i];
/** Migrations only ever touch the `control` schema. */
const OTHER_SCHEMAS = /\b(telemetry|drizzle)\s*\./i;

export const GATEWAY_READ_TABLES = [
  "api_keys",
  "environments",
  "orgs",
  "projects",
  "provider_credentials",
] as const;

export function checkMigrationFiles(dir: string): string[] {
  const problems: string[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const text = readFileSync(path.join(dir, file), "utf8");
    for (const re of FORBIDDEN) if (re.test(text)) problems.push(`${file}: contains ${re.source}`);
    if (OTHER_SCHEMAS.test(text)) problems.push(`${file}: touches the telemetry or drizzle schema`);
  }
  return problems;
}

export async function checkControlSchema(sql: Sql): Promise<string[]> {
  const problems: string[] = [];

  const tables = await sql<{ relname: string; relrowsecurity: boolean }[]>`
    select c.relname, c.relrowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'control' and c.relkind = 'r' and c.relname <> '__control_migrations'
    order by c.relname`;
  if (tables.length === 0) problems.push("no tables in the control schema");
  for (const t of tables) {
    if (!t.relrowsecurity) problems.push(`control.${t.relname}: row level security is off`);
  }

  const policies = await sql<{ tablename: string; cmd: string; roles: string[]; qual: string }[]>`
    select tablename, cmd, roles::text[] as roles, qual
    from pg_policies where schemaname = 'control' and policyname = 'gateway_read'
    order by tablename`;
  const policyTables = policies.map((p) => p.tablename);
  if (policyTables.join() !== [...GATEWAY_READ_TABLES].join()) {
    problems.push(
      `gateway_read policies on [${policyTables.join(", ")}], expected [${GATEWAY_READ_TABLES.join(", ")}]`,
    );
  }
  for (const p of policies) {
    if (p.cmd !== "SELECT" || p.roles.join() !== "routy_gateway" || p.qual !== "true") {
      problems.push(`control.${p.tablename}: gateway_read is not "for select to routy_gateway using (true)"`);
    }
  }

  const [view] = await sql`
    select 1 from pg_views where schemaname = 'control' and viewname = 'org_effective_plan'`;
  if (!view) problems.push("control.org_effective_plan view is missing");

  return problems;
}

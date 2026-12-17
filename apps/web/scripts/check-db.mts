/**
 * `pnpm db:check`: CI guard for the control schema (dashboard spec 2.2).
 * Always scans drizzle/*.sql for statements that would disable RLS or drop the gateway's
 * policies/view; with DATABASE_URL set, also checks the migrated database.
 */
import path from "node:path";
import postgres from "postgres";
import { checkControlSchema, checkMigrationFiles } from "../src/db/checks";

const problems = checkMigrationFiles(path.join(import.meta.dirname, "..", "drizzle"));

const url = process.env.DATABASE_URL;
if (url) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    problems.push(...(await checkControlSchema(sql)));
  } finally {
    await sql.end();
  }
} else {
  console.log("DATABASE_URL not set: checked migration files only.");
}

if (problems.length) {
  console.error(`Control schema check failed:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("Control schema OK: RLS on every table, 5 gateway_read policies, org_effective_plan present.");

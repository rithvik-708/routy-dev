/**
 * `pnpm db:migrate`: applies drizzle/ to DATABASE_URL.
 *
 * Runs only as `routy_dashboard` (dashboard spec 2.2), so that role owns every control
 * table: the gateway's SELECT (C4.1 default privileges) and the owner's RLS bypass depend
 * on it. `--allow-any-role` is for tests only.
 */
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}
const allowAnyRole = process.argv.includes("--allow-any-role");

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const [row] = await sql<{ current_user: string }[]>`select current_user`;
  if (row?.current_user !== "routy_dashboard" && !allowAnyRole) {
    console.error(
      `Refusing to migrate as "${row?.current_user}". Connect as routy_dashboard so it owns the control tables (C4.1).`,
    );
    process.exitCode = 1;
  } else {
    await migrate(drizzle(sql), {
      migrationsFolder: path.join(import.meta.dirname, "..", "drizzle"),
      migrationsSchema: "control",
      migrationsTable: "__control_migrations",
    });
    console.log(`Migrations applied as ${row?.current_user}.`);
  }
} finally {
  await sql.end();
}

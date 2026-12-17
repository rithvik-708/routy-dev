import { defineConfig } from "drizzle-kit";

/**
 * Only the `control` schema (contract C2): migrations never touch `telemetry` or `drizzle`,
 * and the migrations table lives in `control` so it never meets the gateway's
 * `drizzle.__drizzle_migrations` (C4.2).
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  schemaFilter: ["control"],
  migrations: { schema: "control", table: "__control_migrations" },
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
  strict: true,
  verbose: true,
});

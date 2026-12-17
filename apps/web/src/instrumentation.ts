/** Runs once when the Next.js server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.DATABASE_URL) {
    // The landing and public pages need no database; dashboard pages will fail without it.
    console.warn("DATABASE_URL is not set: dashboard pages are unavailable.");
    return;
  }
  const { verifyDatabaseSettings } = await import("./db/client");
  await verifyDatabaseSettings();
}

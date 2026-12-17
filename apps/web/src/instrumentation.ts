/** Runs once when the Next.js server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // C7: private upstreams are for local development and tests only.
  if (process.env.NODE_ENV === "production" && process.env.ROUTY_ALLOW_PRIVATE_UPSTREAMS === "true" && !process.env.ROUTY_E2E_TESTS) {
    throw new Error("ROUTY_ALLOW_PRIVATE_UPSTREAMS=true is not allowed when NODE_ENV=production");
  }
  if (!process.env.DATABASE_URL) {
    // The landing and public pages need no database; dashboard pages will fail without it.
    console.warn("DATABASE_URL is not set: dashboard pages are unavailable.");
    return;
  }
  const { verifyDatabaseSettings } = await import("./db/client");
  await verifyDatabaseSettings();
}

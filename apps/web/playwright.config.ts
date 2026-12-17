import { defineConfig, devices } from "@playwright/test";

/**
 * E2E and visual tests. Screenshots are only comparable when rendered by the same
 * browser build and fonts, so visual tests run in the official Playwright image
 * (`pnpm e2e:docker`, and the same image in CI).
 *
 * BASE_URL points the tests at an already-running server (used to capture the
 * landing baseline from the pre-monorepo build). Without it, Playwright starts
 * `next start` on the production build.
 */
const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "./e2e",
  snapshotPathTemplate: "{testDir}/landing-baseline/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "npx next start --hostname 127.0.0.1 --port 3000",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});

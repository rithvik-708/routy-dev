import { expect, test } from "@playwright/test";
import { MAILPIT, signIn, unique } from "./helpers";

/**
 * Sign-in end to end (DB-1): magic link through the local Supabase stack and Mailpit (C16).
 * Runs only when MAILPIT_URL is set and the app was built against local Supabase.
 */
test.skip(!MAILPIT, "needs the local Supabase stack (MAILPIT_URL)");

test("first sign-in with a magic link creates the account and lands on onboarding", async ({ page }) => {
  await signIn(page, unique("new"));
  await expect(page).toHaveURL(/\/onboarding$/);

  // Session cookies are httpOnly + sameSite=lax; only the "signed in" hint is readable by scripts.
  const cookies = await page.context().cookies();
  const session = cookies.filter((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
  expect(session.length).toBeGreaterThan(0);
  for (const c of session) expect(c).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  expect(cookies.find((c) => c.name === "routy_signed_in")).toMatchObject({ value: "1", httpOnly: false });

  // The landing's nav now offers the dashboard.
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Dashboard" })).toBeVisible();

  // No projects yet: /projects sends you to onboarding.
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/onboarding$/);

  // Projects you can't see, and /admin for non-admins, are 404s.
  expect((await page.goto("/p/not-mine"))?.status()).toBe(404);
  expect((await page.goto("/admin"))?.status()).toBe(404);

  // A signed-in user who opens /login goes to /projects (then onboarding: no projects).
  await page.goto("/login");
  await expect(page).toHaveURL(/\/onboarding$/);

  // Account page, then sign out.
  await page.goto("/account");
  await expect(page.getByText("Email link")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Sign in" })).toBeVisible();

  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login\?next=%2Fprojects$/);
});

test("signed-out visitors keep their destination; admins can open /admin", async ({ page, browser }) => {
  // A customer org for the admin to manage (DB-10): first sign-in creates it with a trial.
  const customer = unique("admin-target");
  const other = await browser.newContext();
  await signIn(await other.newPage(), customer);
  await other.close();

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin$/);
  await signIn(page, "admin@test.routy.dev", "/login?next=%2Fadmin");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();

  // Find the org by its owner's email; never rely on counts (the local DB keeps every run's orgs).
  await page.getByRole("searchbox", { name: "Search orgs" }).fill(customer);
  await page.getByRole("searchbox", { name: "Search orgs" }).press("Enter");
  const row = page.locator("tr[data-org]").filter({ hasText: customer });
  await expect(row).toHaveCount(1);
  await expect(row.locator("td").nth(3)).toHaveText("pro"); // effective plan: trial

  // A past trial end makes the org Free now.
  await row.getByRole("button", { name: `Manage ${customer}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Or end it on").fill("2020-01-01");
  await dialog.getByRole("button", { name: "Set date" }).click();
  await expect(page.getByText("Trial end saved.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row.locator("td").nth(3)).toHaveText("free");

  // Set the paid plan.
  await row.getByRole("button", { name: `Manage ${customer}` }).click();
  await dialog.getByLabel("Plan").selectOption("enterprise");
  await dialog.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByText("Plan saved.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row.locator("td").nth(3)).toHaveText("enterprise");
  await expect(row.locator("td").nth(4)).toHaveText("enterprise");

  // Founding invite: the link is shown once created.
  await page.getByLabel("Note").fill("e2e startup");
  await page.getByRole("button", { name: "Create code" }).click();
  await expect(page.getByTestId("invite-link")).toHaveText(/\/invite\/[A-Z0-9]{10}$/);
  await expect(page.getByTestId("founding-used")).toHaveText(/^\d+ of 5 founding places used$/);

  // P2 cards: database size, gateway capabilities (the mock), provider key encryption.
  await expect(page.getByTestId("db-card")).toContainText(/\d+ MB of 500 MB \(Supabase Free\)/);
  await expect(page.getByTestId("gateway-card")).toContainText("Contract");
  await expect(page.getByTestId("crypto-card")).toContainText("Current key: v");

  // Founding: mark, then unmark (leaves the shared local DB as it was).
  await row.getByRole("button", { name: `Manage ${customer}` }).click();
  await dialog.getByRole("button", { name: "Mark founding" }).click();
  await expect(page.getByText("Marked founding.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row.locator("td").nth(6)).toHaveText("✓");
  await row.getByRole("button", { name: `Manage ${customer}` }).click();
  await dialog.getByRole("button", { name: "Unmark founding" }).click();
  await expect(page.getByText("Founding removed.")).toBeVisible();
  await page.keyboard.press("Escape");

  // Audit log, filtered to this org: every admin action above is there.
  const orgId = await row.getAttribute("data-org");
  await page.goto(`/admin/audit?org=${orgId}`);
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
  for (const action of ["admin.trial_extended", "admin.plan_changed", "admin.founding_changed", "org.created"])
    await expect(page.locator(`tr[data-audit="${action}"]`).first()).toBeVisible();
});

test("an off-site next is ignored", async ({ page }) => {
  await signIn(page, unique("next"), "/login?next=https%3A%2F%2Fevil.example%2F");
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("the health check is open without signing in", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ status: "ok" });
});

test("the daily cron refuses calls without the right secret", async ({ request }) => {
  expect((await request.post("/api/cron/daily")).status()).toBe(401);
  expect((await request.post("/api/cron/daily", { headers: { "x-cron-secret": "wrong" } })).status()).toBe(401);
});

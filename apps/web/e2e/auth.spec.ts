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

test("signed-out visitors keep their destination; admins can open /admin", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin$/);
  await signIn(page, "admin@test.routy.dev", "/login?next=%2Fadmin");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();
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

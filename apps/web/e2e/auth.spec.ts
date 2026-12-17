import { type Page, expect, test } from "@playwright/test";

/**
 * Sign-in end to end (DB-1): magic link through the local Supabase stack and Mailpit (C16).
 * Runs only when MAILPIT_URL is set and the app was built against local Supabase.
 */
const MAILPIT = process.env.MAILPIT_URL;
test.skip(!MAILPIT, "needs the local Supabase stack (MAILPIT_URL)");

async function magicLinkFor(email: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const { messages } = (await res.json()) as { messages: { ID: string }[] };
    if (messages[0]) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json()) as { Text: string };
      const link = /https?:\/\/\S+\/auth\/v1\/verify\?\S+/.exec(msg.Text)?.[0];
      if (link) return link.replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no sign-in email for ${email}`);
}

async function signIn(page: Page, email: string, path = "/login") {
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Sign in to Routy" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();
  await page.goto(await magicLinkFor(email));
}

const unique = (label: string) => `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.routy.dev`;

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

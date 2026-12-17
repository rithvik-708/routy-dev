import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { MAILPIT, signIn, unique } from "./helpers";

/**
 * DB-3 (C17 steps 1–3, and 5 against the mock): magic-link sign-up → onboarding creates a
 * project → a custom provider against the mock's fake provider → a key shown once → the
 * first-request status. The server must allow private upstreams (ROUTY_ALLOW_PRIVATE_UPSTREAMS
 * and ROUTY_E2E_TESTS), since the fake provider is on 127.0.0.1.
 */
const MOCK = process.env.MOCK_GATEWAY_URL;
const DB_URL = process.env.E2E_DATABASE_URL;
test.skip(!MAILPIT || !MOCK || !DB_URL, "needs MAILPIT_URL, MOCK_GATEWAY_URL and E2E_DATABASE_URL");

let sql: postgres.Sql;
test.beforeAll(() => {
  sql = postgres(DB_URL!, { max: 1, onnotice: () => {} });
});
test.afterAll(async () => {
  await sql?.end();
});

const mockState = (project_id: string, body: object) =>
  fetch(`${MOCK}/__mock/state`, { method: "POST", body: JSON.stringify({ project_id, ...body }) });

async function projectOf(email: string, slug: string) {
  const [p] = await sql<{ id: string; trial_ends_at: Date }[]>`
    select p.id, o.trial_ends_at from control.projects p
    join control.orgs o on o.id = p.org_id
    join control.org_members m on m.org_id = o.id
    join control.users u on u.id = m.user_id
    where u.email = ${email} and p.slug = ${slug} and p.deleted_at is null`;
  return p!;
}

test("sign-up → onboarding → provider → key shown once → first request", async ({ page }) => {
  test.setTimeout(90_000);
  const email = unique("onboard");
  await signIn(page, email);

  // Step 1. A new user lands on onboarding, in a 14-day trial.
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("heading", { name: "1. Name your project" })).toBeVisible();
  await page.getByLabel("Project name").fill("Demo");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "2. Add a provider key" })).toBeVisible();
  await expect(page).toHaveURL(/project=demo&step=2/);

  const project = await projectOf(email, "demo");
  const days = (project.trial_ends_at.getTime() - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(13.9);
  const envs = await sql<{ name: string }[]>`select name from control.environments where project_id = ${project.id} order by name`;
  expect(envs.map((e) => e.name)).toEqual(["development", "production", "staging"]);
  await mockState(project.id, { state: "ok", profile: "empty" });

  // Step 2. The custom provider `fake`: a rejected key isn't saved; a good one is verified.
  await expect(page.getByText("Routy calls your provider with your own key. We encrypt it and never show it again.")).toBeVisible();
  await page.getByRole("combobox", { name: /^Provider/ }).selectOption({ label: "Custom OpenAI-compatible" });
  await page.getByLabel("Slug").fill("fake");
  await page.getByLabel("Base URL").fill(`${MOCK}/fake-provider/v1`);
  await page.getByLabel("API key").fill("bad-key");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "rejected" })).toHaveText("fake rejected this key. Check it and try again.");
  await page.getByLabel("API key").fill("good-key-for-e2e");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByRole("heading", { name: "3. Get your Routy key" })).toBeVisible();
  const [cred] = await sql`select provider, slug, last4, environment_id, last_verified_at from control.provider_credentials where project_id = ${project.id}`;
  expect(cred).toMatchObject({ provider: "custom", slug: "fake", last4: "-e2e", environment_id: null });
  expect(cred!.last_verified_at).not.toBeNull();

  // Step 3. A development key, shown once; the modal closes only after "I've copied my key".
  await expect(page.getByRole("radio", { name: "development" })).toBeChecked();
  await expect(page.getByText("Or let your AI agent do it")).toBeVisible();
  await page.getByRole("button", { name: "Create key" }).click();
  const modal = page.getByRole("dialog", { name: "Your development key" });
  await expect(modal).toBeVisible();
  const key = (await modal.getByTestId("new-key").textContent())!.trim();
  expect(key).toMatch(/^rty_dev_[0-9A-Za-z]{32}$/);
  await expect(modal.getByText("Copy it now. You won't see it again.")).toBeVisible();
  await modal.getByRole("tab", { name: ".env (Anthropic SDK)" }).click();
  await expect(modal.getByText("No /v1 at the end: the SDK adds it.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal).toBeVisible();
  await expect(modal.getByRole("button", { name: "Done" })).toBeDisabled();
  await modal.getByLabel("I've copied my key").check();
  await modal.getByRole("button", { name: "Done" }).click();
  await expect(modal).toBeHidden();

  const [row] = await sql`select display_prefix, key_hash from control.api_keys where project_id = ${project.id}`;
  expect(row!.display_prefix).toBe(key.slice(0, 12));
  expect(row!.key_hash).toBe(createHash("sha256").update(key).digest("hex"));

  // Step 4. Waiting, then the first request (the mock switches to its busy fixtures).
  await expect(page).toHaveURL(/step=4&env=development/);
  await expect(page.getByText("Waiting for your first request…")).toBeVisible();
  await expect(page.getByText(key)).toHaveCount(0);
  await mockState(project.id, { profile: "busy" });
  await expect(page.getByText(/✓ First request received: .+ tokens, .+ · \d+ ms/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("link", { name: "Open dashboard" })).toHaveAttribute("href", "/p/demo?env=development");

  // The keys page lists the key by prefix only; the plaintext never comes back.
  await page.goto("/p/demo/keys?env=development");
  await expect(page.getByRole("heading", { name: "API keys" })).toBeVisible();
  await expect(page.getByText(`${key.slice(0, 12)}••••`)).toBeVisible();
  await expect(page.getByText(key)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The providers page shows the verified custom provider.
  await page.goto("/p/demo/providers");
  const provider = page.getByRole("row", { name: /fake/ });
  await expect(provider).toContainText("All environments");
  await expect(provider).toContainText("••••-e2e");
  await expect(provider).toContainText("Verified ✓");
});

test("keys page: create shows the modal once; revoke asks first", async ({ page }) => {
  const email = unique("keys");
  await signIn(page, email);
  await page.getByLabel("Project name").fill("Keys");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "2. Add a provider key" })).toBeVisible();

  await page.goto("/p/keys/keys?env=staging");
  await expect(page.getByRole("combobox", { name: "Environment" })).toHaveValue("staging");
  await page.getByRole("button", { name: "Create key" }).click();
  const modal = page.getByRole("dialog", { name: "Your staging key" });
  const key = (await modal.getByTestId("new-key").textContent())!.trim();
  expect(key).toMatch(/^rty_stg_/);
  await modal.getByLabel("I've copied my key").check();
  await modal.getByRole("button", { name: "Done" }).click();

  const row = page.getByRole("row", { name: /staging-key-1/ });
  await expect(row).toContainText(`${key.slice(0, 12)}••••`);
  await page.reload();
  await expect(page.getByText(key)).toHaveCount(0);

  await row.getByRole("button", { name: "Revoke" }).click();
  const confirm = page.getByRole("dialog", { name: "Revoke staging-key-1?" });
  await expect(confirm).toContainText("Apps using this key will get 401 within a minute.");
  await confirm.getByRole("button", { name: "Revoke key" }).click();
  await expect(page.getByRole("row", { name: /staging-key-1/ })).toHaveCount(0);
});

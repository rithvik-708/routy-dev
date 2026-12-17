import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { MAILPIT, signIn, unique } from "./helpers";

/**
 * DB-4: Overview, Requests, Routing and Settings against the mock gateway's busy fixtures.
 * Needs the local stack (MAILPIT_URL), the mock gateway (MOCK_GATEWAY_URL) and E2E_DATABASE_URL.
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

/** Signs up and creates a project through onboarding; returns its id and the org's id. */
async function setUp(page: Page, label: string) {
  const email = unique(label);
  await signIn(page, email);
  await page.getByLabel("Project name").fill(label);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "2. Add a provider key" })).toBeVisible();
  const [p] = await sql<{ id: string; org_id: string }[]>`
    select p.id, p.org_id from control.projects p join control.org_members m on m.org_id = p.org_id
    join control.users u on u.id = m.user_id where u.email = ${email} and p.slug = ${label}`;
  await fetch(`${MOCK}/__mock/state`, { method: "POST", body: JSON.stringify({ project_id: p!.id, state: "ok", profile: "busy" }) });
  return p!;
}

test("overview renders every widget from the gateway", async ({ page }) => {
  await setUp(page, "overview");
  await page.goto("/p/overview?env=all");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  for (const card of ["Spend", "Requests", "Tokens", "Latency", "Savings", "By model", "By tag"]) {
    await expect(page.getByRole("region", { name: card, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("region", { name: "Spend", exact: true })).toContainText("list prices");
  const savings = page.getByRole("region", { name: "Savings", exact: true });
  await expect(savings).toContainText(/If Routy routed this traffic: save about ₹[\d,]+\/month \(38%\)\./);
  await expect(savings).toContainText("Not yet confirmed by quality checks.");
  await expect(savings).toContainText("gpt-4o → gpt-4o-mini");
  // A trial org is Pro; the mock gateway has no `auto` capability yet.
  await expect(savings).toContainText("Routing goes live soon. We'll tell you.");
  await expect(page.getByRole("region", { name: "By model", exact: true })).toContainText("claude-sonnet-4-5");
  await expect(page.getByRole("region", { name: "By tag", exact: true })).toContainText("support-bot");
  await expect(page.getByText(/other API calls \(embeddings, files, audio…\) passed through without analysis\./)).toBeVisible();
  await expect(page.getByRole("img", { name: "Requests and spend over time, in IST" })).toBeVisible();
  await expect(page.locator(".recharts-surface").first()).toBeVisible();

  await page.getByRole("radio", { name: "24h" }).click();
  await expect(page).toHaveURL(/window=24h/);
  await expect(page.getByRole("radio", { name: "24h" })).toHaveAttribute("aria-checked", "true");
});

test("requests list metadata with load more", async ({ page }) => {
  await setUp(page, "requests");
  await page.goto("/p/requests/requests?env=all");
  await expect(page.getByText("Routy never stores prompts or answers. This is metadata only.")).toBeVisible();
  await expect(page.getByText("Free keeps 7 days, Pro 90.")).toBeVisible();
  const rows = page.locator("tbody tr");
  await expect(rows.first()).toBeVisible();
  const first = await rows.count();
  await page.getByRole("button", { name: "Load more" }).click();
  await expect.poll(() => rows.count()).toBeGreaterThan(first);
});

test("routing: disabled without the capability and on Free; saves with a notice", async ({ page }) => {
  const p = await setUp(page, "routing");
  await page.goto("/p/routing/routing?env=staging");
  await expect(page.getByText(/Settings for staging/)).toBeVisible();
  await expect(page.getByRole("radio", { name: /Shadow/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Routing/ })).toBeDisabled();
  await expect(page.getByText("Coming soon")).toBeVisible();

  await sql`update control.orgs set trial_ends_at = now() - interval '1 day' where id = ${p.org_id}`;
  await page.reload();
  await expect(page.getByRole("radio", { name: /Routing/ })).toBeDisabled();
  await expect(page.getByText("Pro feature.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Upgrade" })).toHaveAttribute("href", "/billing");

  await page.getByRole("radio", { name: /Passthrough/ }).check();
  await page.getByLabel("Daily spend cap ($)").fill("0");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "above 0" })).toBeVisible();
  await page.getByLabel("Daily spend cap ($)").fill("25");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. Takes effect within seconds.")).toBeVisible();
  const [env] = await sql`select mode, daily_spend_cap_usd from control.environments where project_id = ${p.id} and name = 'staging'`;
  expect(env).toEqual({ mode: "passthrough", daily_spend_cap_usd: "25.00" });

  // A Free org still on `auto` (trial ended) sees the paused message.
  await sql`update control.environments set mode = 'auto' where project_id = ${p.id} and name = 'production'`;
  await page.goto("/p/routing/routing?env=production");
  await expect(page.getByText("Routing is paused because the Pro trial ended.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Routing/ })).toBeChecked();
});

test("settings: rename, daily limit, delete by typing the slug", async ({ page }) => {
  const p = await setUp(page, "settings");
  await page.goto("/p/settings/settings");
  await expect(page.getByText("No daily limit")).toBeVisible(); // trial = Pro
  await page.getByLabel("Project name").fill("Renamed");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(page.getByText("Project renamed.")).toBeVisible();
  const [{ name }] = await sql`select name from control.projects where id = ${p.id}`;
  expect(name).toBe("Renamed");

  await sql`update control.orgs set trial_ends_at = now() - interval '1 day' where id = ${p.org_id}`;
  await page.reload();
  await expect(page.getByText("5,000/day on Free")).toBeVisible();

  await page.getByRole("button", { name: "Delete project" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this project?" });
  const confirm = dialog.getByRole("button", { name: "Delete project" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(/to confirm/).fill("settings");
  await confirm.click();
  await expect(page).toHaveURL(/\/onboarding$/); // the only project is gone
  const [row] = await sql`select deleted_at is not null as deleted from control.projects where id = ${p.id}`;
  expect(row!.deleted).toBe(true);
  expect((await page.goto("/p/settings"))?.status()).toBe(404);
});

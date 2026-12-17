import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { MAILPIT, signIn, unique } from "./helpers";

/**
 * DB-5 (2.9): warning, exceeded and blocked through the mock's /__mock/state. Toasts once per
 * day, pop-ups until dismissed (persisted), banners until the state resets.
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

test("limit notifications: toast once, modal until dismissed, banner until reset", async ({ page }) => {
  test.setTimeout(90_000);
  const email = unique("alerts");
  await signIn(page, email);
  await page.getByLabel("Project name").fill("alerts");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "2. Add a provider key" })).toBeVisible();
  const [p] = await sql<{ id: string; user_id: string }[]>`
    select p.id, u.id as user_id from control.projects p join control.org_members m on m.org_id = p.org_id
    join control.users u on u.id = m.user_id where u.email = ${email} and p.slug = 'alerts'`;
  const setState = (state: string) =>
    fetch(`${MOCK}/__mock/state`, { method: "POST", body: JSON.stringify({ project_id: p!.id, state, profile: "busy" }) });
  const bell = page.getByRole("button", { name: /^Notifications/ });
  const modal = page.getByRole("dialog");

  // warning: one toast a day and a bell item; no modal or banner.
  await setState("warning");
  await page.goto("/p/alerts");
  await expect(page.getByText("alerts has used 80% of today's request limit.")).toBeVisible();
  await expect(bell).toHaveAccessibleName("Notifications (1)");
  await bell.click();
  await expect(page.getByRole("menuitem", { name: /alerts: 80% of today's limit used \([\d,]+\/5,000\)/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-banner]")).toHaveCount(0);
  await expect(modal).toHaveCount(0);
  await page.reload();
  await expect(bell).toHaveAccessibleName("Notifications (1)");
  await page.waitForTimeout(500);
  await expect(page.getByText("alerts has used 80% of today's request limit.")).toHaveCount(0);

  // exceeded: toast, modal (until dismissed), amber banner, chip in the switcher.
  await setState("exceeded");
  await page.reload();
  await expect(modal).toBeVisible();
  await expect(modal.getByRole("heading", { name: "You've hit today's request limit" })).toBeVisible();
  await expect(modal).toContainText(/alerts reached 5,000 requests today at \d{1,2}:\d{2} (am|pm) IST\. Your app is fine/);
  await expect(modal).toContainText("The limit resets at 5:30 am IST.");
  await expect(modal.getByRole("link", { name: "Upgrade to Pro" })).toHaveAttribute("href", "/billing");
  await expect(page.getByText("Daily limit reached on alerts. Requests still go through but aren't analysed.")).toBeVisible();
  const banner = page.locator("[data-banner]");
  await expect(banner).toHaveAttribute("data-banner", "amber");
  await expect(banner).toContainText(/Daily limit reached at .+ IST\. [\d,]+ requests weren't analysed\. Resets 5:30 am IST\./);
  await expect(page.locator("header [data-limit-state]")).toHaveText("Limit reached");
  await modal.getByRole("button", { name: "OK" }).click();
  await expect(modal).toHaveCount(0);
  await expect(banner.getByRole("link", { name: "Upgrade" })).toHaveAttribute("href", "/billing");
  await expect
    .poll(async () => (await sql`select kind from control.notification_dismissals where user_id = ${p!.user_id} and project_id = ${p!.id}`).map((r) => r.kind))
    .toEqual(["limit_exceeded"]);
  await page.reload();
  await expect(banner).toHaveAttribute("data-banner", "amber");
  await page.waitForTimeout(500);
  await expect(modal).toHaveCount(0);

  // blocked: its own modal although the exceeded one was dismissed, and a red banner.
  await setState("blocked");
  await page.reload();
  await expect(modal.getByRole("heading", { name: "Requests are being rejected" })).toBeVisible();
  await expect(modal).toContainText(/alerts sent [\d,]+ requests today, 10× its daily limit\. Routy is now returning 429 errors/);
  await expect(banner).toHaveAttribute("data-banner", "red");
  await expect(banner).toContainText("Routy is rejecting requests for alerts until 5:30 am IST (10× its daily limit).");
  await page.keyboard.press("Escape"); // closing counts as dismissing
  await expect(modal).toHaveCount(0);
  await expect(banner.getByRole("link", { name: "Upgrade now" })).toBeVisible();
  await page.reload();
  await expect(banner).toHaveAttribute("data-banner", "red");
  await page.waitForTimeout(500);
  await expect(modal).toHaveCount(0);

  // The /projects card shows the chip too.
  await page.goto("/projects");
  await expect(page.locator('main [data-limit-state="blocked"], #main [data-limit-state="blocked"]').first()).toHaveText("Rejecting requests");

  // Reset (new UTC day): everything clears.
  await setState("ok");
  await page.goto("/p/alerts");
  await expect(bell).toHaveAccessibleName("Notifications");
  await expect(banner).toHaveCount(0);
  await expect(page.locator("header [data-limit-state]")).toHaveCount(0);
});

test("the dismiss endpoint checks kind, day and origin", async ({ page }) => {
  const email = unique("dismiss");
  await signIn(page, email);
  await page.getByLabel("Project name").fill("dismiss");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "2. Add a provider key" })).toBeVisible();
  const [p] = await sql<{ id: string }[]>`
    select p.id from control.projects p join control.org_members m on m.org_id = p.org_id
    join control.users u on u.id = m.user_id where u.email = ${email} and p.slug = 'dismiss'`;
  const today = new Date().toISOString().slice(0, 10);
  const post = (data: object, headers: Record<string, string> = {}) =>
    page.request.post(`/api/projects/${p!.id}/notifications/dismiss`, { data, headers: { origin: "http://127.0.0.1:3000", ...headers } });

  expect((await post({ kind: "limit_exceeded", day: today })).status()).toBe(200);
  expect((await post({ kind: "nope", day: today })).status()).toBe(400);
  expect((await post({ kind: "limit_exceeded", day: "2020-01-01" })).status()).toBe(400);
  expect((await post({ kind: "limit_exceeded", day: today }, { origin: "https://evil.example" })).status()).toBe(403);
  const usage = await (await page.request.get(`/api/projects/${p!.id}/usage`)).json();
  expect(usage.dismissed).toEqual({ limit_warning: false, limit_exceeded: true, limit_blocked: false });
});

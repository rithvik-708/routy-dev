import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { MAILPIT, signIn, unique } from "./helpers";

/**
 * DB-9: billing page, plan banners, founding invites and the webhook's door. No request ever
 * reaches Razorpay here: the e2e server has no RAZORPAY_* variables, so billing shows as
 * unavailable. The Checkout test runs only with test-mode keys (never in CI).
 */
const DB_URL = process.env.E2E_DATABASE_URL;

test("the Razorpay webhook rejects unsigned calls (no secret configured)", async ({ request }) => {
  const r = await request.post("/api/webhooks/razorpay", {
    data: { event: "subscription.activated" },
    headers: { "x-razorpay-signature": "00".repeat(32), "x-razorpay-event-id": "evt_e2e" },
  });
  expect(r.status()).toBe(400);
  // And it isn't behind the session redirect.
  expect(r.headers()["content-type"]).toContain("application/json");
});

test("the CSP report endpoint is off outside the report-only test run", async ({ request }) => {
  expect((await request.post("/api/csp-report", { data: { "csp-report": {} } })).status()).toBe(404);
});

test("billing APIs need a session", async ({ request }) => {
  for (const path of ["/api/billing/subscribe", "/api/billing/verify", "/api/billing/cancel", "/api/billing/switch"]) {
    expect((await request.post(path, { data: {}, headers: { origin: new URL(test.info().project.use.baseURL!).origin } })).status()).toBe(401);
  }
});

test("a signed-out invite link goes to login and back", async ({ page }) => {
  await page.goto("/invite/ABCDEFGHIJ");
  await expect(page).toHaveURL(/\/login\?next=%2Finvite%2FABCDEFGHIJ$/);
});

test.describe("signed in", () => {
  test.skip(!MAILPIT || !DB_URL, "needs MAILPIT_URL and E2E_DATABASE_URL");

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} });
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  const orgOf = async (email: string) =>
    (
      await sql<{ org_id: string }[]>`
        select m.org_id from control.org_members m join control.users u on u.id = m.user_id where u.email = ${email}`
    )[0]!.org_id;

  test("billing page, plan banners and an invalid invite", async ({ page }) => {
    const email = unique("billing");
    await signIn(page, email);
    await expect(page).toHaveURL(/\/onboarding/);
    const orgId = await orgOf(email);

    // Fresh 14-day trial: no plan banner. Billing lists 2.10.1 and says it's unavailable.
    await page.goto("/billing");
    await expect(page.getByRole("heading", { name: "Billing" })).toBeVisible();
    await expect(page.locator("[data-plan-banner]")).toHaveCount(0);
    await expect(page.getByText("✓ no daily request limit")).toBeVisible();
    await expect(page.getByText("✓ 5,000 requests a day (requests over it still go through, unanalysed)")).toBeVisible();
    await expect(page.getByText("₹14,999/month")).toBeVisible();
    await expect(page.getByTestId("billing-actions")).toContainText("Billing isn't available yet.");

    // Two days of trial left → the trial banner on every app page.
    await sql`update control.orgs set trial_ends_at = now() + interval '2 days' - interval '1 minute' where id = ${orgId}`;
    await page.goto("/projects");
    await expect(page.locator('[data-plan-banner="trial_ending"]')).toContainText(
      "Your Pro trial ends in 2 days. Subscribe to keep routing, 3 projects and 90-day history.",
    );
    await page.locator('[data-plan-banner="trial_ending"]').getByRole("link", { name: "Subscribe" }).click();
    await expect(page).toHaveURL(/\/billing$/);

    // Trial over.
    await sql`update control.orgs set trial_ends_at = now() - interval '1 day' where id = ${orgId}`;
    await page.goto("/account");
    await expect(page.locator('[data-plan-banner="trial_ended"]')).toContainText(
      "Your Pro trial has ended. You're on Free now; nothing broke, and your keys still work.",
    );

    // Payment failed, retries exhausted, in grace.
    await sql`update control.orgs set plan_grace_until = now() + interval '5 days' where id = ${orgId}`;
    await sql`insert into control.billing_subscriptions (org_id, razorpay_subscription_id, razorpay_plan_id, variant, status, short_url)
              values (${orgId}, ${`sub_e2e${Date.now()}`}, 'plan_list', 'list', 'halted', 'https://rzp.io/i/e2e')`;
    await page.goto("/account");
    const halted = page.locator('[data-plan-banner="payment_halted"]');
    await expect(halted).toContainText("Payment failed. Pro stays on until");
    await expect(halted.getByRole("link", { name: "Fix payment" })).toHaveAttribute("href", "https://rzp.io/i/e2e");

    await page.goto("/invite/NOPE000000");
    await expect(page.getByText("This invite link isn't valid.")).toBeVisible();
  });

  test("a founding invite: accept, welcome, then used", async ({ page }) => {
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from control.orgs where is_founding`;
    test.skip(n >= 5, "all founding places are used in this database");
    const code = `E2E${Date.now().toString(36).toUpperCase()}`.slice(0, 10).padEnd(10, "0");
    await sql`insert into control.invite_codes (code, note) values (${code}, 'e2e')`;
    const email = unique("founding");
    let orgId: string | null = null;
    try {
      await signIn(page, email, `/login?next=${encodeURIComponent(`/invite/${code}`)}`);
      await expect(page).toHaveURL(new RegExp(`/invite/${code}$`));
      orgId = await orgOf(email);
      await page.getByRole("button", { name: "Accept founding invite" }).click();
      await expect(
        page.getByText(
          "Welcome, founding partner. You'll pay ₹9,999/month for life while you're subscribed. Thank you for backing us early.",
        ),
      ).toBeVisible();
      await page.goto("/billing");
      await expect(page.getByText("₹9,999/month, founding price, for life")).toBeVisible();
    } finally {
      // Give the place back: the cap counts every org ever founding.
      if (orgId) await sql`update control.orgs set is_founding = false where id = ${orgId}`;
      await sql`delete from control.invite_codes where code = ${code}`;
    }
  });

  test("Checkout opens in Razorpay test mode", async ({ page }) => {
    test.skip(!process.env.RAZORPAY_KEY_ID, "needs Razorpay test-mode keys; never runs in CI");
    await signIn(page, unique("checkout"));
    await page.goto("/billing");
    await page.getByRole("button", { name: /^Subscribe to Pro/ }).click();
    await expect(page.frameLocator("iframe.razorpay-checkout-frame").locator("body")).toBeVisible({ timeout: 20_000 });
  });
});

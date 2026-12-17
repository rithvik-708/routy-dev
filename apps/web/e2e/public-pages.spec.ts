import { expect, test, type Page } from "@playwright/test";

/**
 * DB-7: /pricing and the Razorpay KYC pages (spec 2.13). Static pages, no Supabase needed,
 * so this runs in the landing CI job too.
 */

const PUBLIC_PAGES = ["/pricing", "/legal/terms", "/legal/privacy", "/legal/refunds", "/legal/delivery", "/contact"];

function collectCspViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on("console", (msg) => {
    if (/Content Security Policy|Refused to (load|execute|apply|connect|frame)/i.test(msg.text())) violations.push(msg.text());
  });
  return violations;
}

for (const path of [...PUBLIC_PAGES, "/"]) {
  test(`${path} footer links to /pricing and all five legal pages`, async ({ page, request }) => {
    const violations = collectCspViolations(page);
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    const footer = page.getByRole("navigation", { name: "Footer: company" });
    const hrefs = await footer.getByRole("link").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    expect(hrefs).toEqual(PUBLIC_PAGES);
    for (const href of hrefs) expect((await request.get(href!)).status(), href!).toBe(200);
    expect(violations, `CSP violations on ${path}`).toEqual([]);
  });
}

test("pricing shows the three plans and Start free goes to /login", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.locator("[data-plan]")).toHaveCount(3);
  await expect(page.locator('[data-plan="free"]')).toContainText("₹0");
  await expect(page.locator('[data-plan="pro"]')).toContainText("₹14,999");
  await expect(page.locator('[data-plan="pro"]')).toContainText("a direct support channel with the founders");
  await expect(page.locator('[data-plan="enterprise"]')).toContainText("Custom");
  await expect(page.getByText("Founding price ₹9,999/month for life, for our first 5 startups, by invitation.")).toBeVisible();
  const startFree = page.getByRole("link", { name: "Start free" });
  await expect(startFree).toHaveCount(2);
  for (const href of await startFree.evaluateAll((els) => els.map((e) => e.getAttribute("href")))) expect(href).toBe("/login");
});

test("legal pages mark unfilled details TO FILL, never raw braces", async ({ page }) => {
  await page.goto("/contact");
  const body = await page.locator("main").innerText();
  expect(body).not.toContain("{{");
  // While content/legal.ts still has placeholders, each one shows a visible marker.
  const markers = page.locator("[data-to-fill]");
  if ((await markers.count()) > 0) {
    await expect(markers.first()).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  }
});

test("refunds page carries the spec wording", async ({ page }) => {
  await page.goto("/legal/refunds");
  await expect(
    page.getByText(
      "Cancel any time from the billing page. Pro stays on until the end of the month you paid for. If you ask within 7 days of a charge, we refund that charge in full.",
    ),
  ).toBeVisible();
});

test("section anchors on other pages point back to the landing", async ({ page }) => {
  await page.goto("/legal/terms");
  await expect(page.getByRole("navigation", { name: "Footer: resources" }).getByRole("link", { name: "FAQ" })).toHaveAttribute(
    "href",
    "/#faq",
  );
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Footer: resources" }).getByRole("link", { name: "FAQ" })).toHaveAttribute(
    "href",
    "#faq",
  );
});

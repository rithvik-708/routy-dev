import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { MAILPIT, signIn, unique } from "./helpers";

/**
 * DB-2: dashboard pages read the mock gateway's fixture data, through the browser API.
 * Needs the local stack (MAILPIT_URL), the mock gateway (MOCK_GATEWAY_URL) and a database URL
 * to seed a project, since creating projects in the UI arrives in DB-3.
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

/** A project with its 3 environments in the user's org, as onboarding (DB-3) will create it. */
async function seedProject(email: string, slug: string) {
  const [org] = await sql<{ org_id: string }[]>`
    select m.org_id from control.org_members m join control.users u on u.id = m.user_id where u.email = ${email}`;
  const id = randomUUID();
  await sql.begin(async (tx) => {
    await tx`insert into control.projects (id, org_id, name, slug) values (${id}, ${org!.org_id}, ${`Demo ${slug}`}, ${slug})`;
    await tx`insert into control.environments (project_id, name) select ${id}, n from unnest(array['production','staging','development']) n`;
  });
  return id;
}

const mockState = (project_id: string, body: object) =>
  fetch(`${MOCK}/__mock/state`, { method: "POST", body: JSON.stringify({ project_id, ...body }) });

test("the projects page shows today's usage and limit state from the gateway", async ({ page }) => {
  const email = unique("usage");
  await signIn(page, email);
  const id = await seedProject(email, "demo");
  await mockState(id, { state: "ok", profile: "busy" });

  await page.goto("/projects");
  const card = page.getByRole("link", { name: /Demo demo/ });
  await expect(card).toContainText("1,820 / 5,000 requests today");
  await expect(card).toContainText("spend");
  await expect(card.locator("[data-limit-state]")).toHaveCount(0);

  for (const [state, label] of [
    ["warning", "80% used"],
    ["exceeded", "Limit reached"],
    ["blocked", "Rejecting requests"],
  ] as const) {
    await mockState(id, { state });
    await page.reload();
    // Exceeded and blocked also open the limit pop-up (DB-5), which hides the page until closed.
    if (state !== "warning") await page.getByRole("dialog").getByRole("button", { name: "OK" }).click();
    await expect(card.locator(`[data-limit-state="${state}"]`)).toHaveText(label);
  }
});

test("the browser API proxies C12 and checks the project first", async ({ page }) => {
  const email = unique("api");
  await signIn(page, email);
  const id = await seedProject(email, "api");
  await mockState(id, { state: "ok", profile: "busy" });
  const api = page.request;

  const usage = await api.get(`/api/projects/${id}/usage`);
  expect(usage.status()).toBe(200);
  expect(await usage.json()).toMatchObject({ project_id: id, limit: 5000, state: "ok" });

  const overview = await (await api.get(`/api/projects/${id}/overview?window=24h`)).json();
  expect(overview.series).toHaveLength(24);
  const requests = await (await api.get(`/api/projects/${id}/requests?limit=10`)).json();
  expect(requests.items).toHaveLength(10);
  expect(requests.next_cursor).toBeTruthy();
  expect((await api.get(`/api/projects/${id}/keys-usage`)).status()).toBe(200);
  expect((await (await api.get("/api/catalogue")).json()).models.length).toBeGreaterThan(0);
  expect((await (await api.get("/api/gateway/capabilities")).json()).contract_version).toBe("1.0");

  // Bad parameters are stopped before the gateway.
  expect((await api.get(`/api/projects/${id}/requests?limit=500`)).status()).toBe(400);
  expect((await api.get(`/api/projects/${id}/overview?window=1y`)).status()).toBe(400);
  expect((await api.get(`/api/projects/${id}/usage?day=yesterday`)).status()).toBe(400);
  // An environment of another project is not passed on.
  expect((await api.get(`/api/projects/${id}/overview?environment_id=${randomUUID()}`)).status()).toBe(404);

  // Someone else's project, or no project at all: 404 in the error shape.
  const other = await api.get(`/api/projects/${randomUUID()}/usage`);
  expect(other.status()).toBe(404);
  expect(await other.json()).toEqual({ error: { code: "not_found", message: "Not found." } });
});

test("signed-out API calls get 401", async ({ request }) => {
  const r = await request.get(`/api/projects/${randomUUID()}/usage`);
  expect(r.status()).toBe(401);
  expect((await r.json()).error.code).toBe("unauthorized");
});

import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join, resolve } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import postgres from "postgres";
import { MAILPIT, signIn, unique } from "./helpers";

/**
 * DB-6: the built routy-cli against the local dashboard, with the device approval done here in the
 * browser (C17 step 10 with the mock gateway as the API origin). Build the CLI first:
 * `pnpm --filter routy-cli build`.
 */
const MOCK = process.env.MOCK_GATEWAY_URL;
const DB_URL = process.env.E2E_DATABASE_URL;
const CLI = resolve(__dirname, "../../../packages/cli/dist/index.js");
const APP = process.env.BASE_URL ?? "http://127.0.0.1:3000";
test.skip(!MAILPIT || !MOCK || !DB_URL, "needs MAILPIT_URL, MOCK_GATEWAY_URL and E2E_DATABASE_URL");
test.skip(!existsSync(CLI), "build the CLI first: pnpm --filter routy-cli build");

let sql: postgres.Sql;
test.beforeAll(() => {
  sql = postgres(DB_URL!, { max: 1, onnotice: () => {} });
});
test.afterAll(async () => {
  await sql?.end();
});

/** A sample app folder and a private config folder, under test-results (mounted in the container). */
function sandbox() {
  const base = resolve(__dirname, "../test-results");
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, "cli-"));
  mkdirSync(join(dir, "app"));
  mkdirSync(join(dir, "config"));
  return { app: join(dir, "app"), config: join(dir, "config") };
}

interface Run {
  child: ChildProcess;
  stderr: () => string;
  done: Promise<{ code: number; stdout: string; stderr: string }>;
}

function cli(sb: { app: string; config: string }, args: string[]): Run {
  const child = spawn(process.execPath, [CLI, ...args, "--app-url", APP, "--api-url", MOCK!], {
    cwd: sb.app,
    env: { NODE_ENV: "test", PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: sb.config, XDG_CONFIG_HOME: sb.config },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout!.on("data", (d: Buffer) => (stdout += d));
  child.stderr!.on("data", (d: Buffer) => (stderr += d));
  const done = new Promise<{ code: number; stdout: string; stderr: string }>((r) => child.on("close", (code: number | null) => r({ code: code ?? -1, stdout, stderr })));
  return { child, stderr: () => stderr, done };
}

async function approvalUrl(run: Run): Promise<string> {
  await expect.poll(() => /Code: [A-Z]{4}-[A-Z]{4}/.test(run.stderr()), { timeout: 15_000 }).toBe(true);
  return /(https?:\/\/\S+\/device\?code=[A-Z]{4}-[A-Z]{4})/.exec(run.stderr())![1]!;
}

async function createDemoWithFakeProvider(page: Page) {
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByLabel("Project name").fill("Demo");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "2. Add a provider key" })).toBeVisible();
  await page.getByRole("combobox", { name: /^Provider/ }).selectOption({ label: "Custom OpenAI-compatible" });
  await page.getByLabel("Slug").fill("fake");
  await page.getByLabel("Base URL").fill(`${MOCK}/fake-provider/v1`);
  await page.getByLabel("API key").fill("good-key-for-e2e");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByRole("heading", { name: "3. Get your Routy key" })).toBeVisible();
}

test("routy init: device approval in the browser, key in .env, test through the mock", async ({ page }) => {
  test.setTimeout(120_000);
  const email = unique("cli");
  await signIn(page, email);
  await createDemoWithFakeProvider(page);

  const sb = sandbox();
  writeFileSync(join(sb.app, ".env"), "OPENAI_API_KEY=sk-placeholder\n");
  writeFileSync(join(sb.app, "main.py"), "from openai import OpenAI\n\nclient = OpenAI()\n");
  // Its own repo, so `git check-ignore` answers for it (test-results/ is ignored by this repo).
  const ownRepo = spawnSync("git", ["init", "-q"], { cwd: sb.app }).status === 0;

  const init = cli(sb, ["init", "--project", "demo", "--env", "development", "--yes", "--json", "--wait", "60"]);
  const url = await approvalUrl(init);
  expect(url.startsWith(`${APP}/device?code=`)).toBe(true);

  // The /device page: the code, the warning, then Approve.
  await page.goto(url);
  const code = url.split("code=")[1]!;
  await expect(page.getByTestId("device-code")).toHaveText(code);
  await expect(page.getByText(`A computer calling itself “routy-cli on ${hostname()}” (unverified name) wants to sign in to Routy as ${email}.`)).toBeVisible();
  await expect(page.getByText(/Only approve if you just ran routy yourself\./)).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("heading", { name: "Computer approved" })).toBeVisible();

  const r = await init.done;
  expect(r.code, r.stderr).toBe(0);
  const out = JSON.parse(r.stdout);
  expect(out).toEqual({
    project: "demo",
    environment: "development",
    key_prefix: expect.stringMatching(/^rty_dev_[0-9A-Za-z]{4}$/),
    key_reused: false,
    env_file: ".env",
    env_vars_written: ["OPENAI_BASE_URL", "OPENAI_API_KEY"],
    gitignore_updated: ownRepo,
    code_changes: [],
    models_available: 3,
  });
  if (ownRepo) expect(readFileSync(join(sb.app, ".gitignore"), "utf8")).toBe("/.env\n");
  // No key on stdout or stderr: only in the env file.
  expect(r.stdout + r.stderr).not.toMatch(/rty_(dev|cli)_[0-9A-Za-z]{20,}/);
  const env = readFileSync(join(sb.app, ".env"), "utf8");
  expect(env).toMatch(/^# routy: was OPENAI_API_KEY=sk-placeholder {2}\(moved \d{4}-\d{2}-\d{2}\)$/m);
  expect(env).toContain(`OPENAI_BASE_URL=${MOCK}/v1`);
  const key = /^OPENAI_API_KEY=(rty_dev_[0-9A-Za-z]{32})$/m.exec(env)![1]!;

  // The dashboard stored only the hash, created via the CLI, with the audit trail.
  const [row] = await sql`select display_prefix, created_via from control.api_keys where key_hash = ${createHash("sha256").update(key).digest("hex")}`;
  expect(row).toEqual({ display_prefix: out.key_prefix, created_via: "cli" });
  const actions = await sql<{ action: string; actor: string }[]>`
    select a.action, a.actor from control.audit_log a join control.users u on u.id = a.user_id
    where u.email = ${email} and a.action in ('device.approved', 'cli_token.created', 'api_key.created') order by a.created_at, a.id`;
  expect(actions.map((a) => `${a.action}:${a.actor}`)).toEqual(["device.approved:user", "cli_token.created:cli", "api_key.created:cli"]);

  // `routy test` reads the env file and goes through the (mock) gateway.
  const t = await cli(sb, ["test", "--model", "fake/any-model"]).done;
  expect(t.code, t.stderr).toBe(0);
  expect(t.stdout).toContain("x-routy-model: fake/any-model");
  expect(t.stdout).toContain("x-routy-environment: development");

  // Re-running init reuses the key and changes nothing.
  const again = await cli(sb, ["init", "--project", "demo", "--yes", "--json"]).done;
  expect(JSON.parse(again.stdout)).toMatchObject({ key_reused: true, gitignore_updated: false });
  expect(readFileSync(join(sb.app, ".env"), "utf8")).toBe(env);

  // /account lists the session; Revoke logs the CLI out (exit 3).
  await page.goto("/account");
  const sessions = page.getByRole("table").filter({ hasText: "Computer" });
  await expect(sessions.getByText(`routy-cli on ${hostname()}`)).toBeVisible();
  await sessions.getByRole("button", { name: "Revoke" }).click();
  await expect(sessions.getByText(`routy-cli on ${hostname()}`)).toHaveCount(0);
  const who = await cli(sb, ["whoami", "--json"]).done;
  expect(who.code).toBe(3);

  // eject restores the original .env.
  expect((await cli(sb, ["eject", "--yes"]).done).code).toBe(0);
  expect(readFileSync(join(sb.app, ".env"), "utf8")).toBe("OPENAI_API_KEY=sk-placeholder\n");
});

test("routy login --no-wait, then Deny in the browser → exit 4", async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page, unique("cli-deny"));
  const sb = sandbox();
  const first = await cli(sb, ["login", "--no-wait", "--json"]).done;
  expect(first.code).toBe(7);
  const err = JSON.parse(first.stdout).error;
  expect(err.code).toBe("approval_pending");
  const url = /(https?:\/\/\S+\/device\?code=[A-Z]{4}-[A-Z]{4})/.exec(err.message)![1]!;

  await page.goto(url);
  await page.getByRole("button", { name: "Deny" }).click();
  await expect(page.getByRole("heading", { name: "Request denied" })).toBeVisible();

  const second = await cli(sb, ["login", "--no-wait", "--json"]).done;
  expect(second.code).toBe(4);
  expect(JSON.parse(second.stdout).error.code).toBe("access_denied");
  // The code can't be approved any more.
  await page.goto(url);
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
});

test("/agent-setup.md is served as markdown, cached 5 minutes", async ({ request }) => {
  const res = await request.get("/agent-setup.md");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("text/markdown; charset=utf-8");
  expect(res.headers()["cache-control"]).toContain("max-age=300");
  const text = await res.text();
  expect(text).toMatch(/^# Routy setup, for AI coding agents\n/);
  expect(text).toContain("1. In the repository root, run: `npx -y routy-cli@latest login --no-wait`");
  expect(text).toContain("- To undo everything: `npx -y routy-cli@latest eject`.");
});

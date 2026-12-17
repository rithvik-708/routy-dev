import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { APP, FakeServer, sandbox, TOKEN } from "./fake";

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
});

const credentials = (config: string) => JSON.parse(readFileSync(join(config, "routy", "credentials.json"), "utf8"));
const noSecrets = (s: string) => expect(s).not.toMatch(/rty_(dev|stg|prod|cli)_[0-9A-Za-z]{20,}|sk-[A-Za-z0-9-]{6,}/);

describe("login / logout / whoami", () => {
  it("device login: prints the link and code, polls, saves 0600 credentials", async () => {
    const sb = sandbox(server);
    server.slowDownOnce = true;
    // Approve on the 3rd poll.
    const orig = server.fetch;
    server.fetch = (async (u: any, i: any) => {
      if (server.devicePolls === 2) server.device = "approved";
      return orig(u, i);
    }) as typeof fetch;
    const r = await sb.run(["login"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(`Approve this computer in your browser:\n  ${APP}/device?code=BCDF-GHJK\n  Code: BCDF-GHJK`);
    expect(sb.opened).toEqual([`${APP}/device?code=BCDF-GHJK`]);
    const c = credentials(sb.config);
    expect(c).toMatchObject({ app_origin: APP, token: TOKEN, email: "dev@example.com" });
    expect(statSync(join(sb.config, "routy", "credentials.json")).mode & 0o777).toBe(0o600);
    expect(existsSync(join(sb.config, "routy", "pending-login.json"))).toBe(false);
    expect(server.calls.find((c) => c.path === "/api/cli/device/start")!.body).toEqual({ client_name: "routy-cli on Dev Laptop.local" });
  });

  it("--no-wait exits 7 with the link on stdout JSON; a later command resumes the same code", async () => {
    const sb = sandbox(server);
    const r = await sb.run(["login", "--no-wait", "--json"]);
    expect(r.code).toBe(7);
    expect(r.json).toMatchObject({ error: { code: "approval_pending" }, exit_code: 7 });
    expect(r.json.error.message).toContain(`${APP}/device?code=BCDF-GHJK`);
    expect(r.stderr).toContain("Code: BCDF-GHJK");
    expect(statSync(join(sb.config, "routy", "pending-login.json")).mode & 0o777).toBe(0o600);

    server.device = "approved";
    const w = await sb.run(["whoami"]);
    expect(w.code).toBe(3); // whoami never starts a login
    const again = await sb.run(["login", "--no-wait", "--json"]);
    expect(again.code).toBe(0);
    expect(server.calls.filter((c) => c.path === "/api/cli/device/start")).toHaveLength(1);
    expect(again.json).toEqual({ logged_in: true, email: "dev@example.com", app_origin: APP });
  });

  it("login when already logged in needs no approval; an expired token starts a new login", async () => {
    const sb = sandbox(server);
    server.device = "approved";
    await sb.run(["login"]);
    const again = await sb.run(["login", "--no-wait", "--json"]);
    expect(again.json).toEqual({ logged_in: true, email: "dev@example.com", app_origin: APP });
    expect(server.calls.filter((c) => c.path === "/api/cli/device/start")).toHaveLength(1);
    server.tokens.clear();
    server.device = "pending";
    const expired = await sb.run(["login", "--no-wait", "--json"]);
    expect(expired.code).toBe(7);
    expect(server.calls.filter((c) => c.path === "/api/cli/device/start")).toHaveLength(2);
  });

  it("waits at most --wait (30 s for --json), then exits 7", async () => {
    const sb = sandbox(server);
    const r = await sb.run(["login", "--json"]);
    expect(r.code).toBe(7);
    expect(server.devicePolls).toBe(6); // every 5 s for 30 s
  });

  it("denied → exit 4 and the pending code is dropped; no browser over SSH or with --no-browser", async () => {
    const sb = sandbox(server);
    server.device = "denied";
    const r = await sb.run(["login", "--json"], { SSH_CONNECTION: "1 2 3 4" });
    expect(r.code).toBe(4);
    expect(r.json.error.code).toBe("access_denied");
    expect(sb.opened).toEqual([]);
    expect(existsSync(join(sb.config, "routy", "pending-login.json"))).toBe(false);
    await sb.run(["login", "--no-browser", "--no-wait"]);
    expect(sb.opened).toEqual([]);
  });

  it("whoami, logout (revokes), then whoami → exit 3; ROUTY_CLI_TOKEN overrides the file", async () => {
    const sb = sandbox(server);
    expect((await sb.run(["whoami"], { ROUTY_CLI_TOKEN: TOKEN })).stdout).toContain("dev@example.com");
    server.device = "approved";
    await sb.run(["login"]);
    const w = await sb.run(["whoami", "--json"]);
    expect(w.json).toMatchObject({ email: "dev@example.com", plan: "pro" });
    const out = await sb.run(["logout", "--json"]);
    expect(out.json).toEqual({ logged_out: true, token_revoked: true });
    expect(server.tokens.has(TOKEN)).toBe(false);
    expect((await sb.run(["whoami"])).code).toBe(3);
  });

  it("an expired token → exit 3 with a login hint; network → 5; server → 6", async () => {
    const sb = sandbox(server);
    server.tokens.clear();
    const r = await sb.run(["status", "--json"], { ROUTY_CLI_TOKEN: TOKEN });
    expect(r.code).toBe(3);
    expect(r.json.error.message).toContain("routy login");
    expect((await sb.run(["whoami"], { ROUTY_APP_URL: "http://down.test" })).code).toBe(5);
    server.serverError = true;
    expect((await sb.run(["whoami"], { ROUTY_CLI_TOKEN: TOKEN })).code).toBe(6);
  });
});

describe("init", () => {
  const login = async (sb: ReturnType<typeof sandbox>) => {
    server.device = "approved";
    expect((await sb.run(["login"])).code).toBe(0);
  };

  it("C17 step 10: existing provider, creates a key, rewrites .env, never prints the key", async () => {
    const sb = sandbox(server);
    server.addProject("demo", [{ slug: "fake", provider: "custom", scope: "all", last4: "abcd", status: "active" }]);
    writeFileSync(join(sb.cwd, ".env"), "OPENAI_API_KEY=sk-placeholder\n");
    writeFileSync(join(sb.cwd, "app.py"), "from openai import OpenAI\nclient = OpenAI()\n");
    server.device = "approved";
    const r = await sb.run(["init", "--project", "demo", "--env", "development", "--yes", "--json"]);
    expect(r.code).toBe(0);
    expect(server.calls.some((c) => c.path.endsWith("/providers"))).toBe(false);
    expect(r.json).toEqual({
      project: "demo",
      environment: "development",
      key_prefix: expect.stringMatching(/^rty_dev_.{4}$/),
      key_reused: false,
      env_file: ".env",
      env_vars_written: ["OPENAI_BASE_URL", "OPENAI_API_KEY"],
      gitignore_updated: true,
      code_changes: [],
      models_available: 3,
    });
    const env = readFileSync(join(sb.cwd, ".env"), "utf8");
    expect(env).toContain("# routy: was OPENAI_API_KEY=sk-placeholder  (moved 2026-12-17)");
    expect(env).toContain("OPENAI_BASE_URL=http://api.test/v1");
    expect(env).toContain(`OPENAI_API_KEY=${server.keys[0]!.key}`);
    expect(readFileSync(join(sb.cwd, ".gitignore"), "utf8")).toBe("/.env\n");
    expect(server.calls.find((c) => c.method === "POST" && c.path.endsWith("/keys"))!.body).toEqual({ environment: "development", name: "dev-laptop-local-20261217" });
    noSecrets(r.stdout);
    noSecrets(r.stderr);

    // Re-running is idempotent: same key, same file.
    const again = await sb.run(["init", "--project", "demo", "--yes", "--json"]);
    expect(again.json).toMatchObject({ key_reused: true, gitignore_updated: false });
    expect(readFileSync(join(sb.cwd, ".env"), "utf8")).toBe(env);
    expect(server.keys).toHaveLength(1);

    // --new-key forces a new one; the block is updated in place.
    const fresh = await sb.run(["init", "--project", "demo", "--yes", "--json", "--new-key"]);
    expect(fresh.json.key_reused).toBe(false);
    expect(readFileSync(join(sb.cwd, ".env"), "utf8").match(/# routy: was/g)).toHaveLength(1);

    // test reads the env file.
    const t = await sb.run(["test", "--model", "fake/any-model"]);
    expect(t.code).toBe(0);
    expect(t.stdout).toContain("x-routy-model: fake/any-model");
    expect(t.stdout).toContain("x-routy-environment: development");
    expect(t.stderr).toContain("one tiny chat completion");

    // eject restores the original.
    const e = await sb.run(["eject", "--yes", "--json"]);
    expect(e.json).toMatchObject({ changed: true, lines_restored: 1 });
    expect(readFileSync(join(sb.cwd, ".env"), "utf8")).toBe("OPENAI_API_KEY=sk-placeholder\n");
  });

  it("uploads the provider key from the env file only, after --yes; skips rty_ values; reports code changes", async () => {
    const sb = sandbox(server);
    server.addProject("solo");
    writeFileSync(join(sb.cwd, ".env.local"), "ANTHROPIC_API_KEY=rty_dev_notaproviderkey\nOPENAI_API_KEY=sk-test-1234WXYZ\n");
    writeFileSync(join(sb.cwd, "a.ts"), 'import Anthropic from "@anthropic-ai/sdk";\nexport const c = new Anthropic({ baseURL: "https://api.anthropic.com" });\n');
    await login(sb);
    const r = await sb.run(["init", "--yes", "--json"], { OPENAI_API_KEY: "sk-agents-own-key" });
    expect(r.code).toBe(0);
    const upload = server.calls.find((c) => c.path.endsWith("/providers"))!;
    expect(upload.body).toEqual({ provider: "openai", api_key: "sk-test-1234WXYZ", scope: "all", force: false });
    expect(r.json.env_file).toBe(".env.local");
    expect(r.json.env_vars_written).toEqual(["OPENAI_BASE_URL", "OPENAI_API_KEY", "ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY"]);
    expect(r.json.code_changes).toEqual([
      { file: "a.ts", line: 2, finding: 'the base URL is written in code ("https://api.anthropic.com")', suggestion: expect.stringContaining("ANTHROPIC_BASE_URL"), auto_fixed: false },
    ]);
    noSecrets(r.stdout);
  });

  it("asks before uploading on a terminal; without --yes and no terminal → exit 2", async () => {
    server.addProject("solo");
    const sb = sandbox(server);
    writeFileSync(join(sb.cwd, ".env"), "OPENAI_API_KEY=sk-test-1234WXYZ\n");
    await login(sb);
    const r = await sb.run(["init", "--json"]);
    expect(r.code).toBe(2);
    expect(r.json.error.message).toContain("--yes");

    const tty = sandbox(server, { tty: true, answers: [""] });
    writeFileSync(join(tty.cwd, ".env"), "OPENAI_API_KEY=sk-test-1234WXYZ\n");
    await login(tty);
    const t = await tty.run(["init"]);
    expect(t.code).toBe(0);
    expect(t.stdout).toContain("Saved OpenAI key ••••WXYZ");
  });

  it("no key anywhere → tells the user where to add one, polls, exits 7 when --wait runs out", async () => {
    const sb = sandbox(server);
    server.addProject("solo");
    await login(sb);
    const r = await sb.run(["init", "--json", "--wait", "20"], { OPENAI_API_KEY: "sk-process-env-is-ignored" });
    expect(r.code).toBe(7);
    expect(r.json.error).toEqual({ code: "provider_key_needed", message: `Add a provider key at ${APP}/p/solo/providers, then run this command again.` });
    expect(server.calls.filter((c) => c.path === "/api/cli/projects").length).toBeGreaterThanOrEqual(4);
  });

  it("project choice: several + --yes → exit 2; none → creates one named after the folder; --new-project", async () => {
    const sb = sandbox(server);
    server.addProject("a", [{ slug: "openai", provider: "openai", scope: "all", last4: "1234", status: "active" }]);
    server.addProject("b");
    await login(sb);
    const r = await sb.run(["init", "--yes", "--json"]);
    expect(r.code).toBe(2);
    expect(r.json.error.message).toBe("Pass --project <slug>. Your projects: a, b.");

    const empty = new FakeServer();
    server = empty;
    const sb2 = sandbox(empty);
    empty.device = "approved";
    await sb2.run(["login"]);
    await sb2.run(["init", "--yes", "--json", "--wait", "0"]);
    expect(empty.calls.find((c) => c.method === "POST" && c.path === "/api/cli/projects")!.body).toEqual({ name: sb2.cwd.split("/").pop() });
    await sb2.run(["init", "--yes", "--json", "--wait", "0", "--new-project", "Other App"]);
    expect(empty.projects.map((p) => p.slug)).toContain("other-app");
  });

  it("the whole thing from logged out: login is part of init", async () => {
    const sb = sandbox(server);
    server.addProject("demo", [{ slug: "fake", provider: "custom", scope: "all", last4: "abcd", status: "active" }]);
    const first = await sb.run(["init", "--yes", "--json"]);
    expect(first.code).toBe(7);
    server.device = "approved";
    const second = await sb.run(["init", "--yes", "--json"]);
    expect(second.code).toBe(0);
    expect(server.calls.filter((c) => c.path === "/api/cli/device/start")).toHaveLength(1);
  });
});

describe("other commands", () => {
  const ready = async () => {
    const sb = sandbox(server);
    server.addProject("demo", [{ slug: "fake", provider: "custom", scope: "all", last4: "abcd", status: "active" }]);
    server.device = "approved";
    await sb.run(["login"]);
    return sb;
  };

  it("status", async () => {
    const sb = await ready();
    const r = await sb.run(["status", "--env", "production", "--json"]);
    expect(r.json).toMatchObject({ project: "demo", environment: "production", mode: "shadow", usage: { requests: 2, state: "ok" } });
    expect((await sb.run(["status"])).stdout).toContain("2 requests of 1000");
  });

  it("providers list / add --from-env", async () => {
    const sb = await ready();
    expect((await sb.run(["providers", "list"])).stdout).toContain("fake");
    writeFileSync(join(sb.cwd, ".env"), "GROQ_KEY=gsk_abc123\n");
    const r = await sb.run(["providers", "add", "groq", "--from-env", "GROQ_KEY", "--scope", "staging", "--json"]);
    expect(r.json).toMatchObject({ provider: "groq", last4: "c123", verified: true });
    expect(server.calls.at(-1)!.body).toMatchObject({ provider: "groq", api_key: "gsk_abc123", scope: "staging" });
    expect((await sb.run(["providers", "add", "groq"])).code).toBe(2);
    const missing = await sb.run(["providers", "add", "groq", "--from-env", "NOPE", "--json"]);
    expect(missing.json.error.code).toBe("key_not_found");
  });

  it("keys create prints the key only on a terminal; otherwise needs --write-env; list; revoke", async () => {
    const sb = await ready();
    const noTty = await sb.run(["keys", "create", "--env", "staging", "--json"]);
    expect(noTty.code).toBe(2);
    const w = await sb.run(["keys", "create", "--env", "staging", "--write-env", ".env.staging", "--json"]);
    expect(w.json).toMatchObject({ environment: "staging", key_prefix: expect.stringMatching(/^rty_stg_/), env_file: ".env.staging" });
    noSecrets(w.stdout);
    expect(readFileSync(join(sb.cwd, ".env.staging"), "utf8")).toContain(`OPENAI_API_KEY=${server.keys[0]!.key}`);

    const tty = sandbox(server, { tty: true });
    await tty.run(["login"]);
    const shown = await tty.run(["keys", "create", "--env", "production"]);
    expect(shown.stdout).toContain(server.keys[1]!.key);
    expect(shown.stdout).toContain("you won't see it again");

    const list = await sb.run(["keys", "list", "--json"]);
    expect(list.json.keys).toHaveLength(2);
    noSecrets(JSON.stringify(list.json));
    const prefix = list.json.keys[0].key_prefix;
    expect((await sb.run(["keys", "revoke", prefix])).code).toBe(2); // needs --yes off a terminal
    const rv = await sb.run(["keys", "revoke", prefix, "--yes", "--json"]);
    expect(rv.json).toMatchObject({ revoked: true, key_prefix: prefix });
    expect(server.keys[0]!.revoked).toBe(true);
  });

  it("test without --model picks the first non-auto model; no env file → error", async () => {
    const sb = await ready();
    expect((await sb.run(["test"])).code).toBe(1);
    await sb.run(["keys", "create", "--env", "development", "--write-env", ".env"]);
    const r = await sb.run(["test", "--json"]);
    expect(r.json).toMatchObject({ status: 200, model: "fake/any-model", x_routy_environment: "development", x_routy_limit: "ok" });
  });

  it("open", async () => {
    const sb = await ready();
    const r = await sb.run(["open", "--json"]);
    expect(r.json).toEqual({ url: `${APP}/p/demo`, opened: true });
  });

  it("--help and --version on every command; bad usage → 2", async () => {
    const sb = sandbox(server);
    for (const c of ["", "init", "login", "logout", "whoami", "test", "status", "providers", "keys", "eject", "open"]) {
      const r = await sb.run([...(c ? [c] : []), "--help"]);
      expect(r.code).toBe(0);
      expect(r.stdout).toMatch(/Usage: routy/);
      expect((await sb.run([...(c ? [c] : []), "--version"])).stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
    }
    expect((await sb.run(["init", "--bogus"])).code).toBe(2);
    expect((await sb.run(["init", "--env", "prod"])).code).toBe(2);
    expect((await sb.run(["nope"])).code).toBe(2);
    expect(server.calls).toHaveLength(0);
  });

  it("sends the User-Agent", async () => {
    const sb = sandbox(server);
    let ua = "";
    const orig = server.fetch;
    server.fetch = (async (u: any, i: any) => {
      ua = new Headers(i?.headers).get("user-agent") ?? "";
      return orig(u, i);
    }) as typeof fetch;
    await sb.run(["whoami"], { ROUTY_CLI_TOKEN: TOKEN });
    expect(ua).toMatch(/^routy-cli\/[^ ]+ \(linux; node \d+/);
  });
});

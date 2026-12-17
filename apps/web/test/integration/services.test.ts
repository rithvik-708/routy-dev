/**
 * DB-3 services against a real database: project creation, provider credentials (verify,
 * encrypt, uniqueness), API keys, and the C13 notification each change sends.
 * Needs TEST_DASHBOARD_DATABASE_URL (bootstrapped + migrated).
 */
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { decryptCredential, sha256Hex } from "@routy/shared";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { ensureAccount } from "@/server/account";
import { createApiKey, listApiKeys, revokeApiKey } from "@/server/api-keys-service";
import { addCredential, deleteCredential, listCredentials, replaceCredential, setCredentialStatus } from "@/server/credentials-service";
import { UserError } from "@/server/errors";
import { createProject } from "@/server/projects-service";

const URL_ = process.env.TEST_DASHBOARD_DATABASE_URL;
const MASTER_B64 = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8="; // the C6 vector key

describe.skipIf(!URL_)("DB-3 services (database)", () => {
  let client: postgres.Sql;
  let listener: postgres.Sql;
  let db: Db;
  let upstream: Server;
  let upstreamBase: string;
  let upstreamCalls = 0;
  const notices: Record<string, unknown>[] = [];
  const orgIds: string[] = [];
  const userIds: string[] = [];

  async function newAccount(label: string) {
    const id = randomUUID();
    userIds.push(id);
    const { orgId } = await ensureAccount(db, { id, email: `${label}-${id.slice(0, 8)}@test.routy.dev`, name: null });
    orgIds.push(orgId);
    return { userId: id, orgId };
  }

  /** Waits for the notification(s) about `projectId` (or `orgId`) to arrive. */
  async function noticesFor(id: string, n = 1) {
    for (let i = 0; i < 50; i++) {
      const got = notices.filter((m) => m.project_id === id || (m.type === "plan_changed" && m.org_id === id));
      if (got.length >= n) return got;
      await new Promise((r) => setTimeout(r, 20));
    }
    return notices.filter((m) => m.project_id === id);
  }

  beforeAll(async () => {
    process.env.ROUTY_CREDENTIALS_KEY_CURRENT = "1";
    process.env.ROUTY_CREDENTIALS_KEY_V1 = MASTER_B64;
    process.env.ROUTY_ALLOW_PRIVATE_UPSTREAMS = "true";
    client = postgres(URL_!, { max: 4, onnotice: () => {} });
    listener = postgres(URL_!, { max: 1, onnotice: () => {} });
    db = drizzle(client, { schema });
    await listener.listen("routy_control", (payload) => notices.push(JSON.parse(payload)));

    // A fake provider: "good-*" keys verify, "bad-*" get 401, "down-*" get 503.
    upstream = createServer((req, res) => {
      upstreamCalls++;
      const auth = req.headers.authorization ?? "";
      res.writeHead(auth.startsWith("Bearer good") ? 200 : auth.startsWith("Bearer bad") ? 401 : 503);
      res.end("{}");
    });
    await new Promise<void>((r) => upstream.listen(0, "127.0.0.1", r));
    upstreamBase = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}/v1`;
  });

  afterAll(async () => {
    if (orgIds.length) await db.delete(schema.orgs).where(inArray(schema.orgs.id, orgIds));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await listener?.end();
    await client?.end();
    await new Promise((r) => upstream?.close(r));
  });

  describe("projects", () => {
    it("creates the project, its 3 environments, the audit row and a project_updated notice", async () => {
      const { userId, orgId } = await newAccount("proj");
      const p = await createProject(db, { orgId, userId, name: "Demo App" });
      expect(p.slug).toBe("demo-app");
      const envs = await client`select name, mode, strategy from control.environments where project_id = ${p.id} order by name`;
      expect(envs).toEqual([
        { name: "development", mode: "shadow", strategy: "balanced" },
        { name: "production", mode: "shadow", strategy: "balanced" },
        { name: "staging", mode: "shadow", strategy: "balanced" },
      ]);
      expect(await noticesFor(p.id)).toEqual([{ v: 1, type: "project_updated", org_id: orgId, project_id: p.id }]);
      const audit = await client`select action, details from control.audit_log where target_id = ${p.id}`;
      expect(audit).toEqual([{ action: "project.created", details: { name: "Demo App", slug: "demo-app" } }]);
    });

    it("derives a free slug, and refuses a taken explicit one", async () => {
      const { userId, orgId } = await newAccount("slug");
      expect((await createProject(db, { orgId, userId, name: "api" })).slug).toBe("api");
      expect((await createProject(db, { orgId, userId, name: "API" })).slug).toBe("api-2");
      await expect(createProject(db, { orgId, userId, name: "x", slug: "api" })).rejects.toMatchObject({ code: "slug_taken" });
    });

    it("enforces the plan's project limit (C8): 3 during the trial, 1 on Free", async () => {
      const { userId, orgId } = await newAccount("limit");
      for (const name of ["a1", "a2", "a3"]) await createProject(db, { orgId, userId, name });
      await expect(createProject(db, { orgId, userId, name: "a4" })).rejects.toMatchObject({ code: "plan_limit" });

      const free = await newAccount("free");
      await db.update(schema.orgs).set({ trialEndsAt: sql`now() - interval '1 day'` }).where(eq(schema.orgs.id, free.orgId));
      await createProject(db, { ...free, name: "only" });
      await expect(createProject(db, { ...free, name: "second" })).rejects.toThrow("Your plan includes 1 project. Upgrade to Pro for 3.");
    });

    it("holds the limit under concurrent creation", async () => {
      const { userId, orgId } = await newAccount("race");
      const results = await Promise.allSettled(["r1", "r2", "r3", "r4", "r5"].map((name) => createProject(db, { orgId, userId, name })));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    });
  });

  describe("provider credentials", () => {
    let ctx: { orgId: string; projectId: string; userId: string; actor: "user" };
    beforeAll(async () => {
      const a = await newAccount("cred");
      const p = await createProject(db, { ...a, name: "creds" });
      ctx = { ...a, projectId: p.id, actor: "user" };
    });

    it("verifies, encrypts with the row id in the AAD, and notifies", async () => {
      const before = notices.length;
      const r = await addCredential(db, ctx, { provider: "custom", slug: "fake", baseUrl: upstreamBase, apiKey: "good-key-1234", environment: null });
      expect(r).toMatchObject({ ok: true, verified: true });
      if (!r.ok) return;
      const [row] = await db.select().from(schema.providerCredentials).where(eq(schema.providerCredentials.id, r.credentialId));
      expect(row).toMatchObject({ provider: "custom", slug: "fake", baseUrl: upstreamBase, maxTokensField: "max_tokens", last4: "1234", keyVersion: 1, status: "active" });
      expect(row!.lastVerifiedAt).not.toBeNull();
      expect(Buffer.from(row!.ciphertext).toString("utf8")).not.toContain("good-key");
      const plain = decryptCredential({ ciphertext: row!.ciphertext, iv: row!.iv, authTag: row!.authTag, credentialId: row!.id, projectId: ctx.projectId, keyB64: MASTER_B64 });
      expect(plain).toBe("good-key-1234");
      // Bound to its row: another id or project fails.
      expect(() => decryptCredential({ ciphertext: row!.ciphertext, iv: row!.iv, authTag: row!.authTag, credentialId: randomUUID(), projectId: ctx.projectId, keyB64: MASTER_B64 })).toThrow();
      const n = (await noticesFor(ctx.projectId, 2)).slice(-1)[0];
      expect(n).toEqual({ v: 1, type: "credential_changed", org_id: ctx.orgId, project_id: ctx.projectId });
      expect(notices.length).toBeGreaterThan(before);
      const [audit] = await client`select action, details from control.audit_log where target_id = ${r.credentialId}`;
      expect(audit).toEqual({ action: "credential.added", details: { provider: "custom", slug: "fake", scope: "all", last4: "1234", verified: true } });
      expect(JSON.stringify(audit)).not.toContain("good-key");
    });

    it("refuses a second active key for the same slug and scope", async () => {
      await expect(addCredential(db, ctx, { provider: "custom", slug: "fake", baseUrl: upstreamBase, apiKey: "good-key-5678", environment: null })).rejects.toThrow(
        "There's already an active fake key for All environments. Replace it instead.",
      );
      // A different scope is fine.
      const r = await addCredential(db, ctx, { provider: "custom", slug: "fake", baseUrl: upstreamBase, apiKey: "good-key-dev1", environment: "development" });
      expect(r.ok).toBe(true);
    });

    it("does not save a key the provider rejects", async () => {
      const count = async () => (await db.select().from(schema.providerCredentials).where(eq(schema.providerCredentials.projectId, ctx.projectId))).length;
      const n = await count();
      await expect(addCredential(db, ctx, { provider: "custom", slug: "fake2", baseUrl: upstreamBase, apiKey: "bad-key-0000", environment: null })).rejects.toThrow(
        "fake2 rejected this key. Check it and try again.",
      );
      expect(await count()).toBe(n);
    });

    it("offers Save anyway when the provider can't be reached, and saves unverified with force", async () => {
      const input = { provider: "custom", slug: "flaky", baseUrl: upstreamBase, apiKey: "down-key-9999", environment: null } as const;
      expect(await addCredential(db, ctx, input)).toEqual({ ok: false, code: "unreachable", message: "Couldn't reach flaky to check the key (503)." });
      const r = await addCredential(db, ctx, { ...input, force: true });
      expect(r).toMatchObject({ ok: true, verified: false });
    });

    it("saves NVIDIA NIM as Not verified without calling anyone", async () => {
      const calls = upstreamCalls;
      const r = await addCredential(db, ctx, { provider: "nvidia-nim", apiKey: "nvapi-test-abcd", environment: "production" });
      expect(r).toMatchObject({ ok: true, verified: false });
      expect(upstreamCalls).toBe(calls);
    });

    it("validates custom slugs, URLs and keys", async () => {
      const base = { provider: "custom", baseUrl: upstreamBase, apiKey: "good-key", environment: null } as const;
      await expect(addCredential(db, ctx, { ...base, slug: "openai" })).rejects.toBeInstanceOf(UserError);
      await expect(addCredential(db, ctx, { ...base, slug: "Bad Slug" })).rejects.toBeInstanceOf(UserError);
      await expect(addCredential(db, ctx, { ...base, slug: "ok-slug", apiKey: "has space inside" })).rejects.toMatchObject({ code: "invalid_key" });
      await expect(addCredential(db, ctx, { ...base, slug: "ok-slug", baseUrl: "https://u:p@example.com/v1" })).rejects.toMatchObject({ code: "invalid_base_url" });
      await expect(addCredential(db, ctx, { ...base, provider: "nope" })).rejects.toMatchObject({ code: "invalid_provider" });
    });

    it("replaces the key on the same id; disables, re-enables and deletes with notices", async () => {
      const [cred] = (await listCredentials(db, ctx.projectId)).filter((c) => c.slug === "fake" && c.environment === null);
      const r = await replaceCredential(db, ctx, { credentialId: cred!.id, apiKey: "good-key-NEW1" });
      expect(r).toMatchObject({ ok: true, credentialId: cred!.id });
      const [row] = await db.select().from(schema.providerCredentials).where(eq(schema.providerCredentials.id, cred!.id));
      expect(row!.last4).toBe("NEW1");
      expect(decryptCredential({ ...row!, credentialId: row!.id, projectId: ctx.projectId, keyB64: MASTER_B64 })).toBe("good-key-NEW1");

      await setCredentialStatus(db, ctx, cred!.id, "disabled");
      // While it's disabled, a new active key for that scope is allowed...
      await addCredential(db, ctx, { provider: "custom", slug: "fake", baseUrl: upstreamBase, apiKey: "good-key-2nd1", environment: null });
      // ...and re-enabling the old one would clash.
      await expect(setCredentialStatus(db, ctx, cred!.id, "active")).rejects.toMatchObject({ code: "duplicate" });
      await deleteCredential(db, ctx, cred!.id);
      const actions = (await client`select action from control.audit_log where target_id = ${cred!.id} order by id`).map((r) => r.action);
      expect(actions).toEqual(["credential.added", "credential.replaced", "credential.disabled", "credential.deleted"]);
    });
  });

  describe("API keys", () => {
    let ctx: { orgId: string; projectId: string; userId: string; actor: "user" };
    beforeAll(async () => {
      const a = await newAccount("keys");
      const p = await createProject(db, { ...a, name: "keys" });
      ctx = { ...a, projectId: p.id, actor: "user" };
    });

    it("stores only the hash and the display prefix, and returns the key once", async () => {
      const k = await createApiKey(db, ctx, { environment: "development" });
      expect(k.key).toMatch(/^rty_dev_[0-9A-Za-z]{32}$/);
      expect(k).toMatchObject({ name: "development-key-1", displayPrefix: k.key.slice(0, 12) });
      const [row] = await client`select * from control.api_keys where id = ${k.id}`;
      expect(row!.key_hash).toBe(sha256Hex(k.key));
      expect(row!.display_prefix).toBe(k.key.slice(0, 12));
      expect(JSON.stringify(row)).not.toContain(k.key);
      const audits = await client`select details from control.audit_log where target_id = ${k.id}`;
      expect(JSON.stringify(audits)).not.toContain(k.key);
      expect((await createApiKey(db, ctx, { environment: "development" })).name).toBe("development-key-2");
      expect((await createApiKey(db, ctx, { environment: "production", name: "  backend  " })).name).toBe("backend");
      const created = (await noticesFor(ctx.projectId, 4)).filter((n) => n.type === "api_key_created");
      expect(created).toHaveLength(3);
    });

    it("revokes with the key hash in the notice", async () => {
      const k = await createApiKey(db, ctx, { environment: "staging" });
      await revokeApiKey(db, ctx, k.id);
      const n = (await noticesFor(ctx.projectId, 6)).find((m) => m.type === "api_key_revoked");
      expect(n).toEqual({ v: 1, type: "api_key_revoked", org_id: ctx.orgId, project_id: ctx.projectId, key_hash: sha256Hex(k.key) });
      expect((await listApiKeys(db, ctx.projectId)).map((r) => r.id)).not.toContain(k.id);
      await expect(revokeApiKey(db, ctx, k.id)).rejects.toMatchObject({ code: "not_found" });
    });

    it("caps active keys at 20 per environment", async () => {
      const [env] = await client`select id from control.environments where project_id = ${ctx.projectId} and name = 'production'`;
      const have = (await listApiKeys(db, ctx.projectId)).filter((k) => k.environment === "production").length;
      for (let i = have; i < 20; i++) {
        await client`insert into control.api_keys (project_id, environment_id, name, display_prefix, key_hash, created_via)
          values (${ctx.projectId}, ${env!.id}, ${`seed-${i}`}, 'rty_prod_xxx', ${sha256Hex(randomUUID())}, 'dashboard')`;
      }
      await expect(createApiKey(db, ctx, { environment: "production" })).rejects.toMatchObject({ code: "key_limit" });
    });

    it("can't revoke another project's key", async () => {
      const other = await newAccount("other");
      const p = await createProject(db, { ...other, name: "other" });
      const k = await createApiKey(db, { ...other, projectId: p.id, actor: "user" }, { environment: "development" });
      await expect(revokeApiKey(db, ctx, k.id)).rejects.toMatchObject({ code: "not_found" });
    });
  });
});

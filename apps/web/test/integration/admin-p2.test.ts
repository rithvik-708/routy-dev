/**
 * DB-10 P2 against a real database: clear grace, founding mark/unmark with the cap, the audit
 * viewer query and credential re-encryption (spec 2.5.11, C6, C8, C13).
 */
import { randomUUID } from "node:crypto";
import { FOUNDING_CAP, decryptCredential, encryptCredential } from "@routy/shared";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { ensureAccount } from "@/server/account";
import { clearGrace, databaseSizeBytes, listAudit, reencryptCredentials, setFounding } from "@/server/admin-ops";
import { foundingPlacesUsed } from "@/server/admin-service";
import { createProject } from "@/server/projects-service";

const URL_ = process.env.TEST_DASHBOARD_DATABASE_URL;
const V1 = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
const V2 = "ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8=";

describe.skipIf(!URL_)("DB-10 P2 admin operations (database)", () => {
  let client: postgres.Sql;
  let listener: postgres.Sql;
  let db: Db;
  const notices: Record<string, unknown>[] = [];
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let admin: { userId: string };

  async function newOrg(label: string) {
    const id = randomUUID();
    userIds.push(id);
    const { orgId } = await ensureAccount(db, { id, email: `${label}-${id.slice(0, 8)}@test.routy.dev`, name: null });
    orgIds.push(orgId);
    return { orgId, userId: id };
  }
  const waitFor = async (pred: (m: Record<string, unknown>) => boolean, n = 1) => {
    for (let i = 0; i < 50 && notices.filter(pred).length < n; i++) await new Promise((r) => setTimeout(r, 20));
    return notices.filter(pred);
  };
  const auditFor = (targetId: string) =>
    client<{ action: string; details: Record<string, unknown> }[]>`select action, details from control.audit_log where target_id = ${targetId} and action like 'admin.%' order by id`;

  beforeAll(async () => {
    client = postgres(URL_!, { max: 8, onnotice: () => {} });
    listener = postgres(URL_!, { max: 1, onnotice: () => {} });
    db = drizzle(client, { schema });
    await listener.listen("routy_control", (p) => notices.push(JSON.parse(p)));
    admin = { userId: (await newOrg("p2-admin")).userId };
  });

  afterAll(async () => {
    if (orgIds.length) await db.delete(schema.orgs).where(inArray(schema.orgs.id, orgIds));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await listener?.end();
    await client?.end();
  });

  it("clears grace: row, plan_changed, audited as admin.grace_cleared", async () => {
    const { orgId } = await newOrg("grace");
    const until = new Date(Date.now() + 3 * 86_400_000);
    await db.update(schema.orgs).set({ planGraceUntil: until }).where(eq(schema.orgs.id, orgId));
    expect(await clearGrace(db, admin, orgId)).toEqual({ changed: true, foundingLapsed: false });
    const [org] = await db.select({ g: schema.orgs.planGraceUntil }).from(schema.orgs).where(eq(schema.orgs.id, orgId));
    expect(org.g).toBeNull();
    expect(await waitFor((m) => m.type === "plan_changed" && m.org_id === orgId)).toHaveLength(1);
    expect(await auditFor(orgId)).toEqual([{ action: "admin.grace_cleared", details: { from: until.toISOString(), to: null } }]);
    expect(await clearGrace(db, admin, orgId)).toEqual({ changed: false, foundingLapsed: false });
  });

  it("clearing grace while the founding subscription is halted ends the founding price; a list one doesn't", async () => {
    const until = new Date(Date.now() + 3 * 86_400_000);
    const lapses = await newOrg("grace-founding");
    const keeps = await newOrg("grace-list");
    for (const [o, variant] of [
      [lapses, "founding"],
      [keeps, "list"],
    ] as const) {
      await db.update(schema.orgs).set({ planGraceUntil: until, isFounding: true }).where(eq(schema.orgs.id, o.orgId));
      await db.insert(schema.billingSubscriptions).values({
        orgId: o.orgId,
        razorpaySubscriptionId: `sub_g${randomUUID().replace(/-/g, "").slice(0, 12)}`,
        razorpayPlanId: "p",
        variant,
        status: "halted",
      });
    }
    expect(await clearGrace(db, admin, lapses.orgId)).toEqual({ changed: true, foundingLapsed: true });
    expect(await clearGrace(db, admin, keeps.orgId)).toEqual({ changed: true, foundingLapsed: false });
    const rows = await db
      .select({ id: schema.orgs.id, lapsed: schema.orgs.foundingLapsedAt })
      .from(schema.orgs)
      .where(inArray(schema.orgs.id, [lapses.orgId, keeps.orgId]));
    expect(rows.find((r) => r.id === lapses.orgId)?.lapsed).not.toBeNull();
    expect(rows.find((r) => r.id === keeps.orgId)?.lapsed).toBeNull();
    expect((await auditFor(lapses.orgId))[0].details).toMatchObject({ founding_lapsed: true });
    await db.update(schema.orgs).set({ isFounding: false }).where(inArray(schema.orgs.id, [lapses.orgId, keeps.orgId]));
  });

  it("founding: concurrent marks never exceed the cap of 5; unmark frees a place", async () => {
    const base = await foundingPlacesUsed(db);
    const free = FOUNDING_CAP - base;
    expect(free).toBeGreaterThanOrEqual(0);
    const orgs = await Promise.all(Array.from({ length: free + 1 }, (_, i) => newOrg(`founding-${i}`)));
    const results = await Promise.allSettled(orgs.map((o) => setFounding(db, admin, o.orgId, true)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(free);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(rejected.map((r) => (r.reason as Error).message)).toEqual([`All ${FOUNDING_CAP} founding places are used.`]);
    expect(await foundingPlacesUsed(db)).toBe(FOUNDING_CAP);

    const marked = orgs[results.findIndex((r) => r.status === "fulfilled")];
    if (marked) {
      await db.update(schema.orgs).set({ foundingLapsedAt: new Date() }).where(eq(schema.orgs.id, marked.orgId));
      expect(await setFounding(db, admin, marked.orgId, false)).toEqual({ changed: true });
      const [row] = await db.select().from(schema.orgs).where(eq(schema.orgs.id, marked.orgId));
      expect([row.isFounding, row.foundingLapsedAt]).toEqual([false, null]);
      expect((await auditFor(marked.orgId)).map((a) => [a.action, a.details.to])).toEqual([
        ["admin.founding_changed", true],
        ["admin.founding_changed", false],
      ]);
      expect(await foundingPlacesUsed(db)).toBe(FOUNDING_CAP - 1);
    }
    // Leave the database as we found it.
    await db.update(schema.orgs).set({ isFounding: false }).where(inArray(schema.orgs.id, orgs.map((o) => o.orgId)));
  });

  it("lists the audit log newest first, filtered by org and action, with paging", async () => {
    const { orgId } = await newOrg("audit");
    await db.update(schema.orgs).set({ planGraceUntil: new Date(Date.now() + 86_400_000) }).where(eq(schema.orgs.id, orgId));
    await clearGrace(db, admin, orgId);
    const rows = await listAudit(db, { orgId });
    expect(rows.map((r) => r.action)).toEqual(["admin.grace_cleared", "org.created"]);
    expect(await listAudit(db, { orgId, action: "org.created" })).toHaveLength(1);
    expect(await listAudit(db, { orgId, before: rows[0].id })).toHaveLength(1);
    expect((await listAudit(db, { orgId, action: "not.an.action" })).length).toBe(2); // unknown filter ignored
    expect(await databaseSizeBytes(db)).toBeGreaterThan(1_000_000);
  });

  it("re-encrypts credentials onto the current key in place (same id: it is the AAD), skipping undecryptable rows", async () => {
    const { orgId, userId } = await newOrg("reenc");
    const p = await createProject(db, { orgId, userId, name: "reenc" });
    const insert = async (plaintext: string, tamper = false) => {
      const id = randomUUID();
      const enc = encryptCredential({ plaintext, credentialId: id, projectId: p.id, keyVersion: 1, keyB64: V1 });
      await db.insert(schema.providerCredentials).values({
        id,
        projectId: p.id,
        provider: "custom",
        slug: tamper ? "broken" : "fake",
        baseUrl: "https://example.com/v1",
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        authTag: tamper ? Buffer.alloc(16) : enc.authTag,
        keyVersion: 1,
        last4: enc.last4,
      });
      return id;
    };
    const good = await insert("sk-reencrypt-test-1234");
    const bad = await insert("sk-reencrypt-test-5678", true);
    const env = { ROUTY_CREDENTIALS_KEY_V1: V1, ROUTY_CREDENTIALS_KEY_V2: V2, ROUTY_CREDENTIALS_KEY_CURRENT: "2" };

    const r = await reencryptCredentials(db, admin, env, 2);
    expect(r.keyVersion).toBe(2);
    expect(r.reencrypted).toBeGreaterThanOrEqual(1);
    expect(r.failed).toBeGreaterThanOrEqual(1);
    const [g] = await db.select().from(schema.providerCredentials).where(eq(schema.providerCredentials.id, good));
    expect(g.keyVersion).toBe(2);
    expect(decryptCredential({ ciphertext: g.ciphertext, iv: g.iv, authTag: g.authTag, credentialId: good, projectId: p.id, keyB64: V2 })).toBe("sk-reencrypt-test-1234");
    const [b] = await db.select({ v: schema.providerCredentials.keyVersion }).from(schema.providerCredentials).where(eq(schema.providerCredentials.id, bad));
    expect(b.v).toBe(1);
    expect(await waitFor((m) => m.type === "credential_changed" && m.project_id === p.id)).not.toHaveLength(0);
    const [audit] = await client<{ details: Record<string, unknown> }[]>`
      select details from control.audit_log where action = 'admin.credentials_reencrypted' order by id desc limit 1`;
    expect(audit.details).toMatchObject({ keyVersion: 2 });
    expect(JSON.stringify(audit.details)).not.toContain("sk-reencrypt");

    // Rotate back so other local data stays on v1 (the run touches every credential).
    await reencryptCredentials(db, admin, { ...env, ROUTY_CREDENTIALS_KEY_CURRENT: "1" });
    const [back] = await db.select({ v: schema.providerCredentials.keyVersion }).from(schema.providerCredentials).where(eq(schema.providerCredentials.id, good));
    expect(back.v).toBe(1);
  });
});

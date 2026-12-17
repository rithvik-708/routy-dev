/**
 * DB-8: the daily cron's tasks against a real database (spec 2.11, C14). Each task is idempotent.
 * Needs TEST_DASHBOARD_DATABASE_URL (bootstrapped + migrated).
 */
import { randomUUID } from "node:crypto";
import { generateUserCode, sha256Hex } from "@routy/shared";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { ensureAccount } from "@/server/account";
import { createProject } from "@/server/projects-service";
import { cronSecretMatches, runDailyMaintenance } from "@/server/maintenance";

const URL_ = process.env.TEST_DASHBOARD_DATABASE_URL;

describe("cron secret", () => {
  it("matches only the configured secret; an unset secret refuses everything", () => {
    expect(cronSecretMatches("s3cret", "s3cret")).toBe(true);
    expect(cronSecretMatches("s3cret-", "s3cret")).toBe(false);
    expect(cronSecretMatches(null, "s3cret")).toBe(false);
    expect(cronSecretMatches("", "")).toBe(false);
    expect(cronSecretMatches("anything", undefined)).toBe(false);
  });
});

describe.skipIf(!URL_)("daily maintenance (database)", () => {
  let client: postgres.Sql;
  let listener: postgres.Sql;
  let db: Db;
  const notices: Record<string, unknown>[] = [];
  const orgIds: string[] = [];
  const userIds: string[] = [];

  beforeAll(async () => {
    client = postgres(URL_!, { max: 2, onnotice: () => {} });
    listener = postgres(URL_!, { max: 1, onnotice: () => {} });
    db = drizzle(client, { schema });
    await listener.listen("routy_control", (payload) => notices.push(JSON.parse(payload)));
  });

  afterAll(async () => {
    if (orgIds.length) await db.delete(schema.orgs).where(inArray(schema.orgs.id, orgIds));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await listener?.end();
    await client?.end();
  });

  it("deletes old device codes, marks expired CLI tokens, erases credentials of long-deleted projects", async () => {
    const userId = randomUUID();
    userIds.push(userId);
    const { orgId } = await ensureAccount(db, { id: userId, email: `cron-${userId.slice(0, 8)}@test.routy.dev`, name: null });
    orgIds.push(orgId);

    const oldCode = sha256Hex(`old-${userId}`);
    const freshCode = sha256Hex(`fresh-${userId}`);
    await db.insert(schema.deviceCodes).values([
      { deviceCodeHash: oldCode, userCode: generateUserCode(), clientName: "t", expiresAt: new Date(Date.now() - 2 * 86_400_000) },
      { deviceCodeHash: freshCode, userCode: generateUserCode(), clientName: "t", expiresAt: new Date(Date.now() - 3_600_000) },
    ]);

    const [expired, live] = await db
      .insert(schema.cliTokens)
      .values([
        { userId, tokenHash: sha256Hex(`exp-${userId}`), clientName: "t", expiresAt: new Date(Date.now() - 60_000) },
        { userId, tokenHash: sha256Hex(`live-${userId}`), clientName: "t", expiresAt: new Date(Date.now() + 86_400_000) },
      ])
      .returning({ id: schema.cliTokens.id, expiresAt: schema.cliTokens.expiresAt });

    // Two deleted projects with disabled credentials: one deleted 31 days ago, one 29.
    const old = await createProject(db, { orgId, userId, name: "old" });
    const recent = await createProject(db, { orgId, userId, name: "recent" });
    for (const p of [old, recent])
      await db.insert(schema.providerCredentials).values({
        id: randomUUID(),
        projectId: p.id,
        provider: "custom",
        slug: "fake",
        baseUrl: "https://example.com/v1",
        ciphertext: Buffer.from("not-a-real-ciphertext"),
        iv: Buffer.alloc(12, 1),
        authTag: Buffer.alloc(16, 2),
        keyVersion: 1,
        last4: "0000",
        status: "disabled",
      });
    await db.update(schema.projects).set({ deletedAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(schema.projects.id, old.id));
    await db.update(schema.projects).set({ deletedAt: new Date(Date.now() - 29 * 86_400_000) }).where(eq(schema.projects.id, recent.id));

    const first = await runDailyMaintenance(db);
    expect(first.device_codes_deleted).toBeGreaterThanOrEqual(1);
    expect(first.cli_tokens_marked).toBeGreaterThanOrEqual(1);
    expect(first.credentials_erased).toBeGreaterThanOrEqual(1);

    const codes = await db.select({ h: schema.deviceCodes.deviceCodeHash }).from(schema.deviceCodes).where(inArray(schema.deviceCodes.deviceCodeHash, [oldCode, freshCode]));
    expect(codes.map((c) => c.h)).toEqual([freshCode]);

    const tokens = await db.select({ id: schema.cliTokens.id, revokedAt: schema.cliTokens.revokedAt }).from(schema.cliTokens).where(inArray(schema.cliTokens.id, [expired.id, live.id]));
    expect(tokens.find((t) => t.id === expired.id)?.revokedAt?.getTime()).toBe(expired.expiresAt.getTime());
    expect(tokens.find((t) => t.id === live.id)?.revokedAt).toBeNull();

    expect(await db.$count(schema.providerCredentials, eq(schema.providerCredentials.projectId, old.id))).toBe(0);
    expect(await db.$count(schema.providerCredentials, eq(schema.providerCredentials.projectId, recent.id))).toBe(1);

    // C13: the overwrite and the delete each notify credential_changed for the project.
    const changed = (id: string) => notices.filter((m) => m.project_id === id && m.type === "credential_changed");
    for (let i = 0; i < 50 && changed(old.id).length < 2; i++) await new Promise((r) => setTimeout(r, 20));
    expect(changed(old.id)).toEqual([
      { v: 1, type: "credential_changed", org_id: orgId, project_id: old.id },
      { v: 1, type: "credential_changed", org_id: orgId, project_id: old.id },
    ]);
    expect(changed(recent.id)).toEqual([]);

    // Idempotent: a second run finds nothing of ours left to do.
    await runDailyMaintenance(db);
    const [again] = await client<{ n: number }[]>`
      select count(*)::int as n from control.device_codes where device_code_hash = ${oldCode}`;
    expect(again.n).toBe(0);
    expect(await db.$count(schema.providerCredentials, eq(schema.providerCredentials.projectId, recent.id))).toBe(1);
  });
});

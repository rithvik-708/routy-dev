/** DB-5: notification_dismissals per user, project, kind and UTC day. Needs TEST_DASHBOARD_DATABASE_URL. */
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { ensureAccount } from "@/server/account";
import { dismiss, dismissalsFor } from "@/server/dismissals";
import { createProject } from "@/server/projects-service";

const URL_ = process.env.TEST_DASHBOARD_DATABASE_URL;

describe.skipIf(!URL_)("DB-5 dismissals (database)", () => {
  let client: postgres.Sql;
  let db: Db;
  const orgIds: string[] = [];
  const userIds: string[] = [];

  beforeAll(() => {
    client = postgres(URL_!, { max: 2, onnotice: () => {} });
    db = drizzle(client, { schema });
  });
  afterAll(async () => {
    if (orgIds.length) await db.delete(schema.orgs).where(inArray(schema.orgs.id, orgIds));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await client?.end();
  });

  it("records a dismissal once, per user, project, kind and day", async () => {
    const userId = randomUUID();
    userIds.push(userId);
    const { orgId } = await ensureAccount(db, { id: userId, email: `dismiss-${userId.slice(0, 8)}@test.routy.dev`, name: null });
    orgIds.push(orgId);
    const p = await createProject(db, { orgId, userId, name: "dismiss" });
    const none = { limit_warning: false, limit_exceeded: false, limit_blocked: false };

    expect(await dismissalsFor(db, userId, p.id, "2026-12-27")).toEqual(none);
    await dismiss(db, userId, p.id, "limit_exceeded", "2026-12-27");
    await dismiss(db, userId, p.id, "limit_exceeded", "2026-12-27"); // idempotent
    expect(await dismissalsFor(db, userId, p.id, "2026-12-27")).toEqual({ ...none, limit_exceeded: true });
    // Another day, or another user, starts fresh.
    expect(await dismissalsFor(db, userId, p.id, "2026-12-28")).toEqual(none);
    expect(await dismissalsFor(db, randomUUID(), p.id, "2026-12-27")).toEqual(none);
    const [{ n }] = await client`select count(*)::int as n from control.notification_dismissals where project_id = ${p.id}`;
    expect(n).toBe(1);
  });
});

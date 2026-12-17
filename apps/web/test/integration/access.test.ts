/**
 * requireAccess (database half) and first-sign-in setup against a real database.
 * Needs TEST_DASHBOARD_DATABASE_URL (bootstrapped + migrated), like control-schema.test.ts.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { AccessError, type Role, resolveAccess } from "@/server/access-core";
import { ensureAccount } from "@/server/account";

const URL_ = process.env.TEST_DASHBOARD_DATABASE_URL;

async function expectAccessError(p: Promise<unknown>, status: number) {
  await expect(p).rejects.toBeInstanceOf(AccessError);
  await expect(p).rejects.toMatchObject({ status });
}

describe.skipIf(!URL_)("access and first sign-in (database)", () => {
  let client: postgres.Sql;
  let db: Db;
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const person = (label: string) => {
    const id = randomUUID();
    userIds.push(id);
    return { id, email: `${label}-${id.slice(0, 8)}@test.routy.dev`, name: null };
  };

  beforeAll(() => {
    client = postgres(URL_!, { max: 4, onnotice: () => {} });
    db = drizzle(client, { schema });
  });

  afterAll(async () => {
    if (orgIds.length) await db.delete(schema.orgs).where(inArray(schema.orgs.id, orgIds));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await client?.end();
  });

  describe("ensureAccount", () => {
    it("creates the user, an org with a 14-day trial, the owner membership and the audit row", async () => {
      const u = { ...person("first"), name: "Asha Rao" };
      const r = await ensureAccount(db, u);
      orgIds.push(r.orgId);
      expect(r).toMatchObject({ orgCreated: true, hasProjects: false });

      const [org] = await client`
        select name, plan, extract(epoch from (trial_ends_at - created_at))::int as trial_s
        from control.orgs where id = ${r.orgId}`;
      expect(org).toEqual({ name: "Asha's team", plan: "free", trial_s: 14 * 86400 });
      const [m] = await client`select role from control.org_members where org_id = ${r.orgId} and user_id = ${u.id}`;
      expect(m?.role).toBe("owner");
      const audit = await client`select actor, action from control.audit_log where org_id = ${r.orgId}`;
      expect(audit).toEqual([{ actor: "user", action: "org.created" }]);
      const [usr] = await client`select email, name, last_login_at is not null as seen from control.users where id = ${u.id}`;
      expect(usr).toEqual({ email: u.email, name: "Asha Rao", seen: true });
    });

    it("is idempotent: a second sign-in keeps the org and updates last_login_at", async () => {
      const u = person("again");
      const a = await ensureAccount(db, u);
      orgIds.push(a.orgId);
      const [before] = await client`select last_login_at from control.users where id = ${u.id}`;
      await client`select pg_sleep(0.01)`;
      const b = await ensureAccount(db, { ...u, name: null });
      expect(b).toMatchObject({ orgId: a.orgId, orgCreated: false });
      const [after] = await client`select last_login_at from control.users where id = ${u.id}`;
      // drizzle switches this client to string timestamps.
      expect(new Date(after!.last_login_at).getTime()).toBeGreaterThan(new Date(before!.last_login_at).getTime());
      const [{ n }] = (await client`select count(*)::int as n from control.org_members where user_id = ${u.id}`) as [{ n: number }];
      expect(n).toBe(1);
    });

    it("creates exactly one org when two callbacks race", async () => {
      const u = person("race");
      const results = await Promise.all([ensureAccount(db, u), ensureAccount(db, u), ensureAccount(db, u)]);
      orgIds.push(...new Set(results.map((r) => r.orgId)));
      expect(new Set(results.map((r) => r.orgId)).size).toBe(1);
      expect(results.filter((r) => r.orgCreated)).toHaveLength(1);
    });

    it("reports hasProjects once a live project exists", async () => {
      const u = person("proj");
      const { orgId } = await ensureAccount(db, u);
      orgIds.push(orgId);
      await db.insert(schema.projects).values({ orgId, name: "Demo", slug: "demo" });
      expect((await ensureAccount(db, u)).hasProjects).toBe(true);
      await db.update(schema.projects).set({ deletedAt: sql`now()` }).where(eq(schema.projects.orgId, orgId));
    });
  });

  describe("resolveAccess", () => {
    const roles: Role[] = ["member", "admin", "owner"];
    const users = {} as Record<Role, ReturnType<typeof person>>;
    let orgA: string;
    let orgB: string;
    let projectA: string;
    let projectB: string;
    let deletedA: string;
    let outsider: ReturnType<typeof person>;

    beforeAll(async () => {
      const owner = person("owner");
      orgA = (await ensureAccount(db, owner)).orgId;
      orgIds.push(orgA);
      users.owner = owner;
      for (const role of ["member", "admin"] as const) {
        const u = person(role);
        await db.insert(schema.users).values({ id: u.id, email: u.email });
        await db.insert(schema.orgMembers).values({ orgId: orgA, userId: u.id, role });
        users[role] = u;
      }
      outsider = person("outsider");
      orgB = (await ensureAccount(db, outsider)).orgId;
      orgIds.push(orgB);

      [{ id: projectA }] = await db.insert(schema.projects).values({ orgId: orgA, name: "A", slug: "alpha" }).returning({ id: schema.projects.id }) as [{ id: string }];
      [{ id: deletedA }] = await db.insert(schema.projects).values({ orgId: orgA, name: "Old", slug: "old", deletedAt: sql`now()` }).returning({ id: schema.projects.id }) as [{ id: string }];
      [{ id: projectB }] = await db.insert(schema.projects).values({ orgId: orgB, name: "B", slug: "alpha" }).returning({ id: schema.projects.id }) as [{ id: string }];
    });

    for (const have of roles) {
      for (const need of roles) {
        const allowed = roles.indexOf(have) >= roles.indexOf(need);
        it(`${have} asking for ${need} on own project → ${allowed ? "allowed" : "403"}`, async () => {
          const p = resolveAccess(db, users[have].id, { projectId: projectA, role: need });
          if (allowed) {
            await expect(p).resolves.toMatchObject({ org: { id: orgA }, role: have, project: { id: projectA, slug: "alpha" } });
          } else {
            await expectAccessError(p, 403);
          }
        });
      }
    }

    it("another org's project is 404 for every role, by id and by slug", async () => {
      for (const role of roles) {
        await expectAccessError(resolveAccess(db, users[role].id, { projectId: projectB, role: "member" }), 404);
      }
      // Same slug exists in both orgs: slug lookup stays inside the user's own org.
      await expect(resolveAccess(db, users.member.id, { projectSlug: "alpha", role: "member" })).resolves.toMatchObject({
        project: { id: projectA },
      });
      await expect(resolveAccess(db, outsider.id, { projectSlug: "alpha", role: "member" })).resolves.toMatchObject({
        project: { id: projectB },
      });
    });

    it("deleted, unknown and malformed projects are 404, even for the owner", async () => {
      await expectAccessError(resolveAccess(db, users.owner.id, { projectId: deletedA, role: "member" }), 404);
      await expectAccessError(resolveAccess(db, users.owner.id, { projectSlug: "old", role: "member" }), 404);
      await expectAccessError(resolveAccess(db, users.owner.id, { projectId: randomUUID(), role: "member" }), 404);
      await expectAccessError(resolveAccess(db, users.owner.id, { projectId: "not-a-uuid", role: "member" }), 404);
    });

    it("another org by id is 404; own org resolves; no org at all is 404", async () => {
      await expectAccessError(resolveAccess(db, users.owner.id, { orgId: orgB, role: "member" }), 404);
      await expect(resolveAccess(db, users.admin.id, { orgId: orgA, role: "admin" })).resolves.toMatchObject({
        org: { id: orgA },
        role: "admin",
      });
      await expect(resolveAccess(db, users.member.id, { role: "member" })).resolves.toMatchObject({ org: { id: orgA } });
      await expectAccessError(resolveAccess(db, randomUUID(), { role: "member" }), 404);
    });

    it("an org id that doesn't match the project's org is 404", async () => {
      await expectAccessError(resolveAccess(db, users.owner.id, { projectId: projectA, orgId: orgB, role: "member" }), 404);
    });
  });
});

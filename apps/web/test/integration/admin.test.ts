/**
 * DB-10 P1 against a real database: admin plan / trial / limit actions and founding invites
 * (spec 2.5.11). Each action: the row changes, `notifyControl` fires, an `admin.*` audit row is
 * written. Needs TEST_DASHBOARD_DATABASE_URL (bootstrapped + migrated).
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { ensureAccount } from "@/server/account";
import {
  createInviteCode,
  foundingPlacesUsed,
  listAdminOrgs,
  listInviteCodes,
  setOrgPlan,
  setProjectDailyLimit,
  setTrialEnd,
  trialEndFromDate,
} from "@/server/admin-service";
import { createProject, effectivePlan } from "@/server/projects-service";

const URL_ = process.env.TEST_DASHBOARD_DATABASE_URL;

describe.skipIf(!URL_)("DB-10 admin services (database)", () => {
  let client: postgres.Sql;
  let listener: postgres.Sql;
  let db: Db;
  const notices: Record<string, unknown>[] = [];
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const codes: string[] = [];
  let admin: { userId: string };

  async function newUser(label: string) {
    const id = randomUUID();
    userIds.push(id);
    const email = `${label}-${id.slice(0, 8)}@test.routy.dev`;
    const { orgId } = await ensureAccount(db, { id, email, name: null });
    orgIds.push(orgId);
    return { userId: id, orgId, email };
  }

  async function waitFor(pred: (m: Record<string, unknown>) => boolean, n = 1) {
    for (let i = 0; i < 50; i++) {
      if (notices.filter(pred).length >= n) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    return notices.filter(pred);
  }

  const audit = (targetId: string) =>
    client<{ action: string; actor: string; org_id: string | null; user_id: string | null; details: Record<string, unknown> }[]>`
      select action, actor, org_id, user_id, details from control.audit_log where target_id = ${targetId} order by id`;

  beforeAll(async () => {
    client = postgres(URL_!, { max: 4, onnotice: () => {} });
    listener = postgres(URL_!, { max: 1, onnotice: () => {} });
    db = drizzle(client, { schema });
    await listener.listen("routy_control", (payload) => notices.push(JSON.parse(payload)));
    const a = await newUser("admin");
    admin = { userId: a.userId };
  });

  afterAll(async () => {
    if (codes.length) await db.delete(schema.inviteCodes).where(inArray(schema.inviteCodes.code, codes));
    if (orgIds.length) await db.delete(schema.orgs).where(inArray(schema.orgs.id, orgIds));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await listener?.end();
    await client?.end();
  });

  it("sets the plan: row, plan_changed notice, admin.plan_changed audit; environments untouched", async () => {
    const { orgId } = await newUser("plan");
    const p = await createProject(db, { orgId, userId: admin.userId, name: "plan-proj" });
    await db.update(schema.environments).set({ mode: "auto" }).where(eq(schema.environments.projectId, p.id));

    expect(await setOrgPlan(db, admin, orgId, "enterprise")).toEqual({ changed: true });
    const [org] = await db.select().from(schema.orgs).where(eq(schema.orgs.id, orgId));
    expect(org.plan).toBe("enterprise");
    expect(await waitFor((m) => m.type === "plan_changed" && m.org_id === orgId)).toEqual([{ v: 1, type: "plan_changed", org_id: orgId }]);
    const rows = await audit(orgId);
    expect(rows.filter((r) => r.action === "admin.plan_changed")).toEqual([
      { action: "admin.plan_changed", actor: "admin", org_id: orgId, user_id: admin.userId, details: { from: "free", to: "enterprise" } },
    ]);

    // C8: dropping to Free never changes environments.mode.
    await setOrgPlan(db, admin, orgId, "free");
    const envs = await db.select({ mode: schema.environments.mode }).from(schema.environments).where(eq(schema.environments.projectId, p.id));
    expect(envs.map((e) => e.mode)).toEqual(["auto", "auto", "auto"]);

    expect(await setOrgPlan(db, admin, orgId, "free")).toEqual({ changed: false });
    await expect(setOrgPlan(db, admin, orgId, "gold")).rejects.toThrow("Choose free, pro or enterprise.");
    await expect(setOrgPlan(db, admin, randomUUID(), "pro")).rejects.toThrow("That org doesn't exist.");
  });

  it("a past trial end makes the org Free now; audited as admin.trial_extended", async () => {
    const { orgId } = await newUser("trial");
    expect(await effectivePlan(db, orgId)).toBe("pro"); // 14-day trial on sign-up
    const before = notices.filter((m) => m.org_id === orgId && m.type === "plan_changed").length;

    await setTrialEnd(db, admin, orgId, trialEndFromDate("2020-01-01"));
    expect(await effectivePlan(db, orgId)).toBe("free");
    expect(await waitFor((m) => m.type === "plan_changed" && m.org_id === orgId, before + 1)).toHaveLength(before + 1);
    const [row] = (await audit(orgId)).filter((r) => r.action === "admin.trial_extended");
    expect(row).toMatchObject({ actor: "admin", org_id: orgId, user_id: admin.userId, details: { to: "2020-01-01T18:29:59.000Z" } });

    await setTrialEnd(db, admin, orgId, new Date(Date.now() + 7 * 86_400_000));
    expect(await effectivePlan(db, orgId)).toBe("pro");
  });

  it("sets and clears a project's daily limit: project_updated notice, admin.limit_changed audit", async () => {
    const { orgId } = await newUser("limit");
    const p = await createProject(db, { orgId, userId: admin.userId, name: "limits" });

    expect(await setProjectDailyLimit(db, admin, p.id, 3)).toEqual({ changed: true });
    let [row] = await db.select({ l: schema.projects.dailyRequestLimit }).from(schema.projects).where(eq(schema.projects.id, p.id));
    expect(row.l).toBe(3);
    expect(await waitFor((m) => m.type === "project_updated" && m.project_id === p.id && m.org_id === orgId)).not.toHaveLength(0);

    await setProjectDailyLimit(db, admin, p.id, null);
    [row] = await db.select({ l: schema.projects.dailyRequestLimit }).from(schema.projects).where(eq(schema.projects.id, p.id));
    expect(row.l).toBeNull();
    const rows = (await audit(p.id)).filter((r) => r.action === "admin.limit_changed");
    expect(rows.map((r) => [r.actor, r.org_id, r.details])).toEqual([
      ["admin", orgId, { project: p.slug, from: null, to: 3 }],
      ["admin", orgId, { project: p.slug, from: 3, to: null }],
    ]);

    await expect(setProjectDailyLimit(db, admin, p.id, 0)).rejects.toThrow(/whole number above 0/);
    await expect(setProjectDailyLimit(db, admin, randomUUID(), 5)).rejects.toThrow("That project doesn't exist.");
  });

  it("lists orgs with owner, effective plan and projects; searchable by owner email", async () => {
    const u = await newUser("listme");
    await createProject(db, { orgId: u.orgId, userId: u.userId, name: "listed" });
    const [org] = await listAdminOrgs(db, { search: u.email });
    expect(org).toMatchObject({ id: u.orgId, ownerEmail: u.email, effectivePlan: "pro", plan: "free", isFounding: false, subscriptionStatus: null });
    expect(org.projects.map((p) => p.slug)).toEqual(["listed"]);
    expect(await listAdminOrgs(db, { search: `nobody-${randomUUID()}` })).toEqual([]);
  });

  it("creates founding invite codes (10 chars [A-Z0-9]) and audits invite.created", async () => {
    const { code } = await createInviteCode(db, admin, "  Acme AI  ");
    codes.push(code);
    expect(code).toMatch(/^[A-Z0-9]{10}$/);
    const listed = (await listInviteCodes(db)).find((i) => i.code === code);
    expect(listed).toMatchObject({ note: "Acme AI", usedAt: null, usedByOrgName: null });
    expect(await audit(code)).toEqual([
      { action: "invite.created", actor: "admin", org_id: null, user_id: admin.userId, details: { note: "Acme AI" } },
    ]);
  });

  it("counts founding places as orgs ever marked founding, lapsed included", async () => {
    const base = await foundingPlacesUsed(db);
    const a = await newUser("founding-a");
    const b = await newUser("founding-b");
    await db.update(schema.orgs).set({ isFounding: true }).where(eq(schema.orgs.id, a.orgId));
    await db.update(schema.orgs).set({ isFounding: true, foundingLapsedAt: new Date() }).where(eq(schema.orgs.id, b.orgId));
    expect(await foundingPlacesUsed(db)).toBe(base + 2);
  });
});

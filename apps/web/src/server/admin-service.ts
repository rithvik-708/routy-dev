import { FOUNDING_CAP, type Plan, generateInviteCode, isPlan } from "@routy/shared";
import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { billingSubscriptions, inviteCodes, orgEffectivePlan, orgMembers, orgs, projects, users } from "@/db/schema";
import type { Db, DbOrTx } from "@/db/types";
import { writeAudit } from "./audit";
import { UserError } from "./errors";
import { notifyControl } from "./notify";

/**
 * /admin, P1 part (spec 2.5.11): the orgs table, plan / trial / daily-limit actions and founding
 * invites. Every action runs in one transaction with `notifyControl` and an audit row
 * (`actor: 'admin'`, org = the target org, user = the admin). Callers check ROUTY_ADMIN_EMAILS.
 */

export interface AdminContext {
  /** The admin's control.users id. */
  userId: string;
}

export interface AdminProject {
  id: string;
  name: string;
  slug: string;
  dailyRequestLimit: number | null;
}

export interface AdminOrg {
  id: string;
  name: string;
  ownerEmail: string | null;
  createdAt: Date;
  effectivePlan: Plan;
  plan: Plan;
  trialEndsAt: Date | null;
  planGraceUntil: Date | null;
  isFounding: boolean;
  foundingLapsedAt: Date | null;
  subscriptionStatus: string | null;
  subscriptionVariant: string | null;
  projects: AdminProject[];
}

/** Orgs, newest first, with their non-deleted projects. The effective plan comes from the view (C8). */
export async function listAdminOrgs(db: Db, opts: { search?: string; limit?: number } = {}): Promise<AdminOrg[]> {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);
  const owner = db
    .select({ orgId: orgMembers.orgId, email: users.email })
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(eq(orgMembers.role, "owner"))
    .as("owner");
  const search = opts.search?.trim();
  const rows = await db
    .select({
      id: orgs.id,
      name: orgs.name,
      ownerEmail: owner.email,
      createdAt: orgs.createdAt,
      effectivePlan: orgEffectivePlan.effectivePlan,
      plan: orgs.plan,
      trialEndsAt: orgs.trialEndsAt,
      planGraceUntil: orgs.planGraceUntil,
      isFounding: orgs.isFounding,
      foundingLapsedAt: orgs.foundingLapsedAt,
      subscriptionStatus: billingSubscriptions.status,
      subscriptionVariant: billingSubscriptions.variant,
    })
    .from(orgs)
    .innerJoin(orgEffectivePlan, eq(orgEffectivePlan.orgId, orgs.id))
    .leftJoin(owner, eq(owner.orgId, orgs.id))
    .leftJoin(billingSubscriptions, eq(billingSubscriptions.orgId, orgs.id))
    .where(
      search
        ? sql`(${orgs.name} ilike ${`%${search}%`} or ${owner.email} ilike ${`%${search}%`} or ${orgs.id}::text = ${search})`
        : undefined,
    )
    .orderBy(desc(orgs.createdAt), asc(orgs.id))
    .limit(limit);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const projectRows = await db
    .select({ orgId: projects.orgId, id: projects.id, name: projects.name, slug: projects.slug, dailyRequestLimit: projects.dailyRequestLimit })
    .from(projects)
    .where(and(isNull(projects.deletedAt), inArray(projects.orgId, ids)))
    .orderBy(asc(projects.createdAt));
  const byOrg = new Map<string, AdminProject[]>();
  for (const { orgId, ...p } of projectRows) byOrg.set(orgId, [...(byOrg.get(orgId) ?? []), p]);

  return rows.map((r) => ({ ...r, projects: byOrg.get(r.id) ?? [] }));
}

async function lockOrg(tx: DbOrTx, orgId: string) {
  const [org] = await tx
    .select({ id: orgs.id, plan: orgs.plan, trialEndsAt: orgs.trialEndsAt })
    .from(orgs)
    .where(eq(orgs.id, orgId))
    .for("update");
  if (!org) throw new UserError("not_found", "That org doesn't exist.");
  return org;
}

/** Set `orgs.plan` (admin.plan_changed). Never touches `environments.mode` (C8). */
export async function setOrgPlan(db: Db, admin: AdminContext, orgId: string, plan: string): Promise<{ changed: boolean }> {
  if (!isPlan(plan)) throw new UserError("invalid_plan", "Choose free, pro or enterprise.");
  return db.transaction(async (tx) => {
    const org = await lockOrg(tx, orgId);
    if (org.plan === plan) return { changed: false };
    await tx.update(orgs).set({ plan }).where(eq(orgs.id, orgId));
    await notifyControl(tx, { type: "plan_changed", org_id: orgId });
    await writeAudit(tx, {
      orgId,
      userId: admin.userId,
      actor: "admin",
      action: "admin.plan_changed",
      targetType: "org",
      targetId: orgId,
      details: { from: org.plan, to: plan },
    });
    return { changed: true };
  });
}

const DAY_MS = 86_400_000;

/** "+7 / +14 days": from the current trial end, or from now if the trial already ended (or never had one). */
export function extendedTrialEnd(current: Date | null, days: number, now = new Date()): Date {
  const base = current && current > now ? current : now;
  return new Date(base.getTime() + days * DAY_MS);
}

/**
 * "Any date, past included" (2.5.11): the trial runs to the end of that day in IST
 * (23:59:59 +05:30). A past date ends the trial now; today keeps it on until midnight IST.
 */
export function trialEndFromDate(date: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new UserError("invalid_date", "Pick a date.");
  const d = new Date(`${date}T23:59:59+05:30`);
  // Reject dates that don't exist (2026-02-31): the IST calendar day must round-trip.
  const istDay = Number.isNaN(d.getTime()) ? null : new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  if (istDay !== date) throw new UserError("invalid_date", "Pick a date.");
  return d;
}

/** Set `orgs.trial_ends_at` (admin.trial_extended, also for a past date). */
export async function setTrialEnd(db: Db, admin: AdminContext, orgId: string, trialEndsAt: Date): Promise<{ changed: boolean }> {
  if (Number.isNaN(trialEndsAt.getTime())) throw new UserError("invalid_date", "Pick a date.");
  return db.transaction(async (tx) => {
    const org = await lockOrg(tx, orgId);
    if (org.trialEndsAt?.getTime() === trialEndsAt.getTime()) return { changed: false };
    await tx.update(orgs).set({ trialEndsAt }).where(eq(orgs.id, orgId));
    await notifyControl(tx, { type: "plan_changed", org_id: orgId });
    await writeAudit(tx, {
      orgId,
      userId: admin.userId,
      actor: "admin",
      action: "admin.trial_extended",
      targetType: "org",
      targetId: orgId,
      details: { from: org.trialEndsAt?.toISOString() ?? null, to: trialEndsAt.toISOString() },
    });
    return { changed: true };
  });
}

/** Parses the daily-limit field: blank = plan default (null), else a whole number above 0. */
export function parseDailyLimit(input: string): number | null {
  const v = input.trim().replace(/[,_\s]/g, "");
  if (v === "") return null;
  if (!/^\d+$/.test(v)) throw new UserError("invalid_limit", "Enter a whole number above 0, or leave it blank for the plan default.");
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0 || n > 2_147_483_647) {
    throw new UserError("invalid_limit", "Enter a whole number above 0, or leave it blank for the plan default.");
  }
  return n;
}

/** Set a project's `daily_request_limit` (admin.limit_changed); null = plan default. */
export async function setProjectDailyLimit(
  db: Db,
  admin: AdminContext,
  projectId: string,
  limit: number | null,
): Promise<{ changed: boolean }> {
  if (limit !== null && !(Number.isSafeInteger(limit) && limit > 0)) {
    throw new UserError("invalid_limit", "Enter a whole number above 0, or leave it blank for the plan default.");
  }
  return db.transaction(async (tx) => {
    const [p] = await tx
      .select({ orgId: projects.orgId, slug: projects.slug, limit: projects.dailyRequestLimit })
      .from(projects)
      .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
      .for("update");
    if (!p) throw new UserError("not_found", "That project doesn't exist.");
    if (p.limit === limit) return { changed: false };
    await tx.update(projects).set({ dailyRequestLimit: limit }).where(eq(projects.id, projectId));
    await notifyControl(tx, { type: "project_updated", org_id: p.orgId, project_id: projectId });
    await writeAudit(tx, {
      orgId: p.orgId,
      userId: admin.userId,
      actor: "admin",
      action: "admin.limit_changed",
      targetType: "project",
      targetId: projectId,
      details: { project: p.slug, from: p.limit, to: limit },
    });
    return { changed: true };
  });
}

// ---- founding invites

/**
 * Founding places used: orgs ever marked founding (C8 "max 5 orgs ever"; a lapsed founding
 * org keeps `is_founding` and still counts). DB-9's redemption cap check uses this too.
 */
export async function foundingPlacesUsed(db: DbOrTx): Promise<number> {
  const [row] = await db.select({ n: count() }).from(orgs).where(eq(orgs.isFounding, true));
  return row?.n ?? 0;
}

export { FOUNDING_CAP };

export interface InviteCodeRow {
  code: string;
  note: string | null;
  createdAt: Date;
  createdByEmail: string | null;
  usedAt: Date | null;
  usedByOrgName: string | null;
}

export async function listInviteCodes(db: Db, limit = 100): Promise<InviteCodeRow[]> {
  return db
    .select({
      code: inviteCodes.code,
      note: inviteCodes.note,
      createdAt: inviteCodes.createdAt,
      createdByEmail: users.email,
      usedAt: inviteCodes.usedAt,
      usedByOrgName: orgs.name,
    })
    .from(inviteCodes)
    .leftJoin(users, eq(users.id, inviteCodes.createdBy))
    .leftJoin(orgs, eq(orgs.id, inviteCodes.usedByOrg))
    .orderBy(desc(inviteCodes.createdAt))
    .limit(limit);
}

const NOTE_MAX = 200;

/**
 * Create a founding invite code (10 chars `[A-Z0-9]`, C5) and audit `invite.created`. Creation
 * isn't capped: the 5-place cap applies when a code is redeemed (DB-9).
 */
export async function createInviteCode(db: Db, admin: AdminContext, note: string): Promise<{ code: string }> {
  const cleanNote = note.trim().slice(0, NOTE_MAX) || null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateInviteCode();
    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(inviteCodes)
        .values({ code, kind: "founding", note: cleanNote, createdBy: admin.userId })
        .onConflictDoNothing({ target: inviteCodes.code })
        .returning({ code: inviteCodes.code });
      if (inserted.length === 0) return false;
      await writeAudit(tx, {
        orgId: null,
        userId: admin.userId,
        actor: "admin",
        action: "invite.created",
        targetType: "invite_code",
        targetId: code,
        details: { note: cleanNote },
      });
      return true;
    });
    if (created) return { code };
  }
  throw new Error("could not generate a unique invite code");
}

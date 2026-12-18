import { FOUNDING_CAP, decryptCredential, encryptCredential } from "@routy/shared";
import { and, desc, eq, lt, ne, notInArray, sql } from "drizzle-orm";
import { auditLog, billingSubscriptions, orgs, projects, providerCredentials, users } from "@/db/schema";
import type { Db, DbOrTx } from "@/db/types";
import type { AdminContext } from "./admin-service";
import { foundingPlacesUsed } from "./admin-service";
import { AUDIT_ACTIONS, type AuditAction, writeAudit } from "./audit";
import { currentCredentialsKey } from "./credentials-key";
import { UserError } from "./errors";
import { notifyControl } from "./notify";

/**
 * /admin, P2 part (spec 2.5.11): clear grace, mark/unmark founding, the database card, the
 * audit log viewer and credential re-encryption (C6 rotation). Callers check ROUTY_ADMIN_EMAILS.
 */

/**
 * Clearing grace while the founding subscription's payments have stopped (`halted`) also ends
 * the founding price (Emperor, 2026-12-18: "payments stopped and grace cleared or over").
 */
export function clearingGraceEndsFounding(o: {
  isFounding: boolean;
  foundingLapsedAt: Date | null;
  subscriptionStatus: string | null;
  subscriptionVariant: string | null;
}): boolean {
  return o.isFounding && o.foundingLapsedAt === null && o.subscriptionStatus === "halted" && o.subscriptionVariant === "founding";
}

/**
 * Clear `orgs.plan_grace_until` (the grace after a failed payment, 2.10.4), audited as
 * `admin.grace_cleared`, with `plan_changed` so the gateway drops the grace's Pro at once.
 */
export async function clearGrace(db: Db, admin: AdminContext, orgId: string): Promise<{ changed: boolean; foundingLapsed: boolean }> {
  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({ grace: orgs.planGraceUntil, isFounding: orgs.isFounding, foundingLapsedAt: orgs.foundingLapsedAt })
      .from(orgs)
      .where(eq(orgs.id, orgId))
      .for("update");
    if (!org) throw new UserError("not_found", "That org doesn't exist.");
    if (org.grace === null) return { changed: false, foundingLapsed: false };
    const [sub] = await tx
      .select({ status: billingSubscriptions.status, variant: billingSubscriptions.variant })
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.orgId, orgId));
    const lapse = clearingGraceEndsFounding({ ...org, subscriptionStatus: sub?.status ?? null, subscriptionVariant: sub?.variant ?? null });
    await tx
      .update(orgs)
      .set(lapse ? { planGraceUntil: null, foundingLapsedAt: new Date() } : { planGraceUntil: null })
      .where(eq(orgs.id, orgId));
    await notifyControl(tx, { type: "plan_changed", org_id: orgId });
    await writeAudit(tx, {
      orgId,
      userId: admin.userId,
      actor: "admin",
      action: "admin.grace_cleared",
      targetType: "org",
      targetId: orgId,
      details: { from: org.grace.toISOString(), to: null, ...(lapse ? { founding_lapsed: true } : {}) },
    });
    return { changed: true, foundingLapsed: lapse };
  });
}

/** The lock every founding change takes (admin here, invite redemption in billing), so the cap holds. */
export async function lockFounding(tx: DbOrTx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('routy_founding'))`);
}

/**
 * Mark or unmark an org as founding (admin.founding_changed). Marking checks the cap of 5 orgs
 * ever founding (C8) under the founding lock. Unmarking clears `founding_lapsed_at` too and
 * frees the place.
 */
export async function setFounding(db: Db, admin: AdminContext, orgId: string, founding: boolean): Promise<{ changed: boolean }> {
  return db.transaction(async (tx) => {
    await lockFounding(tx);
    const [org] = await tx
      .select({ isFounding: orgs.isFounding, lapsedAt: orgs.foundingLapsedAt })
      .from(orgs)
      .where(eq(orgs.id, orgId))
      .for("update");
    if (!org) throw new UserError("not_found", "That org doesn't exist.");
    if (org.isFounding === founding) return { changed: false };
    if (founding && (await foundingPlacesUsed(tx)) >= FOUNDING_CAP) {
      throw new UserError("founding_full", `All ${FOUNDING_CAP} founding places are used.`);
    }
    await tx
      .update(orgs)
      .set(founding ? { isFounding: true } : { isFounding: false, foundingLapsedAt: null })
      .where(eq(orgs.id, orgId));
    await notifyControl(tx, { type: "plan_changed", org_id: orgId });
    await writeAudit(tx, {
      orgId,
      userId: admin.userId,
      actor: "admin",
      action: "admin.founding_changed",
      targetType: "org",
      targetId: orgId,
      details: { from: org.isFounding, to: founding, lapsed_at: org.lapsedAt?.toISOString() ?? null },
    });
    return { changed: true };
  });
}

/** `pg_database_size(current_database())` in bytes (C4.4 size watch). */
export async function databaseSizeBytes(db: DbOrTx): Promise<number> {
  const rows = await db.execute<{ n: string }>(sql`select pg_database_size(current_database())::text as n`);
  return Number(rows[0]?.n ?? 0);
}

export const DB_LIMIT_MB = 500;
export const DB_WARN_MB = 350;

export interface AuditRow {
  id: number;
  createdAt: Date;
  actor: string;
  action: string;
  orgId: string | null;
  orgName: string | null;
  userEmail: string | null;
  targetType: string | null;
  targetId: string | null;
  details: unknown;
}

export function isAuditAction(v: string): v is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(v);
}

/** Newest first; filters by org and action; `before` = the last id of the previous page. */
export async function listAudit(db: Db, f: { orgId?: string; action?: string; before?: number; limit?: number }): Promise<AuditRow[]> {
  const limit = Math.min(Math.max(f.limit ?? 50, 1), 200);
  const where = and(
    f.orgId ? eq(auditLog.orgId, f.orgId) : undefined,
    f.action && isAuditAction(f.action) ? eq(auditLog.action, f.action) : undefined,
    f.before ? lt(auditLog.id, f.before) : undefined,
  );
  return db
    .select({
      id: auditLog.id,
      createdAt: auditLog.createdAt,
      actor: auditLog.actor,
      action: auditLog.action,
      orgId: auditLog.orgId,
      orgName: orgs.name,
      userEmail: users.email,
      targetType: auditLog.targetType,
      targetId: auditLog.targetId,
      details: auditLog.details,
    })
    .from(auditLog)
    .leftJoin(orgs, eq(orgs.id, auditLog.orgId))
    .leftJoin(users, eq(users.id, auditLog.userId))
    .where(where)
    .orderBy(desc(auditLog.id))
    .limit(limit);
}

export interface ReencryptResult {
  reencrypted: number;
  failed: number;
  projects: number;
  keyVersion: number;
}

/**
 * Re-encrypt every credential not yet under ROUTY_CREDENTIALS_KEY_CURRENT (C6 rotation), in
 * batches. The credential id and project id stay the same (they are the AAD). A row that can't
 * be decrypted (its key version missing from the env, or tampered) is counted and skipped, never
 * aborts the run. One `credential_changed` per project per batch, and one audit row at the end.
 * Plaintext lives only in this function's memory.
 */
export async function reencryptCredentials(
  db: Db,
  admin: AdminContext,
  env: Readonly<Record<string, string | undefined>> = process.env,
  batchSize = 100,
): Promise<ReencryptResult> {
  const current = currentCredentialsKey(env);
  const touchedProjects = new Set<string>();
  const failedIds = new Set<string>();
  let reencrypted = 0;

  for (;;) {
    const done = await db.transaction(async (tx) => {
      const rows = await tx
        .select({
          id: providerCredentials.id,
          projectId: providerCredentials.projectId,
          orgId: projects.orgId,
          ciphertext: providerCredentials.ciphertext,
          iv: providerCredentials.iv,
          authTag: providerCredentials.authTag,
          keyVersion: providerCredentials.keyVersion,
        })
        .from(providerCredentials)
        .innerJoin(projects, eq(projects.id, providerCredentials.projectId))
        .where(
          and(
            ne(providerCredentials.keyVersion, current.version),
            failedIds.size ? notInArray(providerCredentials.id, [...failedIds]) : undefined,
          ),
        )
        .orderBy(providerCredentials.id)
        .limit(batchSize)
        .for("update", { skipLocked: true });
      if (rows.length === 0) return true;

      const changedProjects = new Map<string, string>();
      for (const r of rows) {
        const oldKey = env[`ROUTY_CREDENTIALS_KEY_V${r.keyVersion}`];
        let plaintext: string;
        try {
          if (!oldKey) throw new Error("missing key version");
          plaintext = decryptCredential({ ciphertext: r.ciphertext, iv: r.iv, authTag: r.authTag, credentialId: r.id, projectId: r.projectId, keyB64: oldKey });
        } catch {
          failedIds.add(r.id);
          continue;
        }
        const enc = encryptCredential({ plaintext, credentialId: r.id, projectId: r.projectId, keyVersion: current.version, keyB64: current.keyB64 });
        await tx
          .update(providerCredentials)
          .set({ ciphertext: enc.ciphertext, iv: enc.iv, authTag: enc.authTag, keyVersion: enc.keyVersion, updatedAt: sql`now()` })
          .where(eq(providerCredentials.id, r.id));
        reencrypted++;
        changedProjects.set(r.projectId, r.orgId);
      }
      for (const [projectId, orgId] of changedProjects) {
        touchedProjects.add(projectId);
        await notifyControl(tx, { type: "credential_changed", org_id: orgId, project_id: projectId });
      }
      return false;
    });
    if (done) break;
  }

  const result = { reencrypted, failed: failedIds.size, projects: touchedProjects.size, keyVersion: current.version };
  await writeAudit(db, {
    orgId: null,
    userId: admin.userId,
    actor: "admin",
    action: "admin.credentials_reencrypted",
    targetType: "provider_credentials",
    details: { ...result, failed_ids: [...failedIds].slice(0, 50) },
  });
  return result;
}

/** Credentials still on an older key version, for the admin card. */
export async function credentialsNotOnCurrentKey(db: DbOrTx, currentVersion: number): Promise<number> {
  return db.$count(providerCredentials, ne(providerCredentials.keyVersion, currentVersion));
}


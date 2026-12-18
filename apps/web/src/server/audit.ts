import { auditLog } from "@/db/schema";
import type { DbOrTx } from "@/db/types";

/** The exact `action` strings of spec 2.14. */
export const AUDIT_ACTIONS = [
  "org.created",
  "project.created",
  "project.renamed",
  "project.deleted",
  "environment.mode_changed",
  "environment.strategy_changed",
  "environment.spend_cap_changed",
  "credential.added",
  "credential.replaced",
  "credential.disabled",
  "credential.enabled",
  "credential.deleted",
  "api_key.created",
  "api_key.revoked",
  "cli_token.created",
  "cli_token.revoked",
  "device.approved",
  "device.denied",
  "invite.created",
  "invite.used",
  "billing.subscription_created",
  "billing.status_changed",
  "billing.cancel_requested",
  "admin.plan_changed",
  "admin.grace_cleared",
  "admin.trial_extended",
  "admin.limit_changed",
  "admin.founding_changed",
  "admin.credentials_reencrypted",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export type AuditActor = "user" | "cli" | "admin" | "billing" | "system";

export interface AuditEntry {
  orgId: string | null;
  userId: string | null;
  actor: AuditActor;
  action: AuditAction;
  targetType?: string;
  targetId?: string;
  /** Never secrets: last4, prefixes, old/new values only. */
  details?: Record<string, unknown>;
}

/** Writes one audit row. Call it inside the transaction of the change it records. */
export async function writeAudit(tx: DbOrTx, e: AuditEntry): Promise<void> {
  await tx.insert(auditLog).values({
    orgId: e.orgId,
    userId: e.userId,
    actor: e.actor,
    action: e.action,
    targetType: e.targetType ?? null,
    targetId: e.targetId ?? null,
    details: e.details ?? {},
  });
}

import { createHash, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db/types";
import { writeAudit } from "./audit";
import type { Mailer } from "./email";
import { type TrialEmailResult, sendTrialEmails } from "./emails-service";
import { notifyControl } from "./notify";

/**
 * The daily cron (spec 2.11), called by Cloud Scheduler at 03:30 UTC with `x-cron-secret`.
 * Every task is idempotent: running it twice, or a day late, does no harm (emails carry an
 * idempotency key, 2.16).
 */

/** Constant-time comparison of the `x-cron-secret` header with CRON_SECRET (unset = refuse). */
export function cronSecretMatches(given: string | null, expected: string | undefined): boolean {
  if (!expected || !given) return false;
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export interface MaintenanceResult {
  device_codes_deleted: number;
  cli_tokens_marked: number;
  credentials_erased: number;
  founding_lapsed: number;
  /** Null when email isn't configured (2.16: skipped with a log line). */
  emails: TrialEmailResult | null;
}

export async function runDailyMaintenance(
  db: Db,
  opts: { mailer?: Mailer | null; appOrigin?: string; now?: Date } = {},
): Promise<MaintenanceResult> {
  // Device codes expired more than a day ago.
  const devices = await db.execute(sql`delete from control.device_codes where expires_at < now() - interval '1 day'`);

  // CLI tokens past expires_at: rejected anyway; marked revoked (at their expiry) so lists and
  // lookups don't need to re-check the date.
  const tokens = await db.execute(
    sql`update control.cli_tokens set revoked_at = expires_at where revoked_at is null and expires_at < now()`,
  );

  // C14: credentials of projects deleted more than 30 days ago (disabled at deletion): overwrite
  // the ciphertext with zero bytes, commit, then delete the rows. Each committed change notifies
  // `credential_changed` for its project (C13).
  const due = sql`
    status = 'disabled' and project_id in (
      select id from control.projects where deleted_at is not null and deleted_at < now() - interval '30 days')`;
  const notifyProjects = async (tx: DbOrTx, rows: Iterable<{ project_id: string; org_id: string }>) => {
    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r.project_id)) continue;
      seen.add(r.project_id);
      await notifyControl(tx, { type: "credential_changed", org_id: r.org_id, project_id: r.project_id });
    }
  };
  await db.transaction(async (tx) => {
    const rows = await tx.execute<{ project_id: string; org_id: string }>(sql`
      update control.provider_credentials c
         set ciphertext = decode(repeat('00', octet_length(c.ciphertext)), 'hex'),
             auth_tag = decode(repeat('00', 16), 'hex'),
             updated_at = now()
        from control.projects p
       where p.id = c.project_id and ${due}
   returning c.project_id, p.org_id`);
    await notifyProjects(tx, rows);
  });
  const erased = await db.transaction(async (tx) => {
    const rows = await tx.execute<{ project_id: string; org_id: string }>(sql`
      delete from control.provider_credentials c
       using control.projects p
       where p.id = c.project_id and ${due}
   returning c.project_id, p.org_id`);
    await notifyProjects(tx, rows);
    return rows.length;
  });

  const lapsed = await lapseFoundingAfterHalt(db);

  // 2.11 / 2.16: trial emails, only when email is configured.
  let emails: TrialEmailResult | null = null;
  if (opts.mailer && opts.appOrigin) emails = await sendTrialEmails(db, opts.mailer, opts.appOrigin, opts.now);
  else console.info("cron daily: trial emails skipped (RESEND_API_KEY or ROUTY_EMAIL_DOMAIN not set)");

  return {
    device_codes_deleted: devices.count ?? 0,
    cli_tokens_marked: tokens.count ?? 0,
    credentials_erased: erased,
    founding_lapsed: lapsed,
    emails,
  };
}

/**
 * 2.10.4: a founding org whose founding subscription was halted and whose 7-day grace ended
 * (or was cleared) without a reactivation loses the founding price (`founding_lapsed_at`).
 * A halted list-price subscription keeps it (Emperor, 2026-12-18).
 */
export async function lapseFoundingAfterHalt(db: Db): Promise<number> {
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{ id: string; sub: string }>(sql`
      update control.orgs o
         set founding_lapsed_at = now()
        from control.billing_subscriptions s
       where s.org_id = o.id
         and s.status = 'halted'
         and s.variant = 'founding'
         and o.is_founding
         and o.founding_lapsed_at is null
         and (o.plan_grace_until is null or o.plan_grace_until <= now())
   returning o.id, s.razorpay_subscription_id as sub`);
    for (const r of rows) {
      await notifyControl(tx, { type: "plan_changed", org_id: r.id });
      await writeAudit(tx, {
        orgId: r.id,
        userId: null,
        actor: "system",
        action: "billing.status_changed",
        targetType: "subscription",
        targetId: r.sub,
        details: { founding_lapsed: true, reason: "halted, grace ended or cleared" },
      });
    }
    return rows.length;
  });
}

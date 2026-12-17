import { createHash, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db/types";
import { notifyControl } from "./notify";

/**
 * The daily cron (spec 2.11), called by Cloud Scheduler at 03:30 UTC with `x-cron-secret`.
 * Every task is idempotent: running it twice, or a day late, does no harm. The founding lapse
 * (2.10.4) arrives with DB-9 and the trial emails (2.16) with DB-11.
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
}

export async function runDailyMaintenance(db: Db): Promise<MaintenanceResult> {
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

  return {
    device_codes_deleted: devices.count ?? 0,
    cli_tokens_marked: tokens.count ?? 0,
    credentials_erased: erased,
  };
}

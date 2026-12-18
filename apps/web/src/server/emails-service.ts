import { and, eq, sql } from "drizzle-orm";
import { orgMembers, users } from "@/db/schema";
import type { DbOrTx } from "@/db/types";
import { paymentFailedEmail, subscriptionActiveEmail, trialEndedEmail, trialEndingEmail } from "@/lib/emails";
import type { SubscriptionStatus } from "./billing-service";
import type { Mailer } from "./email";

/** Which transactional emails go out when (spec 2.16), and to whom: the org's owners. */

export async function ownerEmails(db: DbOrTx, orgId: string): Promise<string[]> {
  const rows = await db
    .select({ email: users.email })
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.role, "owner")));
  return rows.map((r) => r.email);
}

/** A webhook change to a subscription, as handed to `afterCommit`. */
export interface BillingTransition {
  eventId: string;
  orgId: string;
  subscriptionId: string;
  from: SubscriptionStatus;
  to: SubscriptionStatus;
  graceUntil: Date | null;
  currentEnd: Date | null;
  shortUrl: string | null;
  /** On the founding price (founding subscription, not lapsed). */
  foundingPrice: boolean;
}

/**
 * The email for a webhook transition, or null: payment failed on entering `pending` or
 * `halted`; subscription active on the first activation (from `created`/`authenticated`).
 */
export function billingEmailFor(t: BillingTransition, appOrigin: string) {
  if (t.from === t.to) return null;
  const founding = t.foundingPrice;
  if (t.to === "pending") return paymentFailedEmail({ appOrigin, halted: false, graceUntil: null, payUrl: t.shortUrl, founding });
  if (t.to === "halted") return paymentFailedEmail({ appOrigin, halted: true, graceUntil: t.graceUntil, payUrl: t.shortUrl, founding });
  if (t.to === "active" && (t.from === "created" || t.from === "authenticated")) {
    return subscriptionActiveEmail({ appOrigin, renewsOn: t.currentEnd, founding });
  }
  return null;
}

export async function sendBillingEmail(db: DbOrTx, mailer: Mailer, t: BillingTransition, appOrigin: string): Promise<boolean> {
  const email = billingEmailFor(t, appOrigin);
  if (!email) return false;
  return mailer.send(await ownerEmails(db, t.orgId), email, `billing:${t.eventId}`);
}

export interface TrialEmailResult {
  trial_ending: number;
  trial_ended: number;
}

/**
 * Daily cron (2.11): "trial ends in 4 days" to orgs whose trial ends 3–4 days from now, and
 * "trial ended" to orgs whose trial ended in the last day. Only Free orgs without a live
 * subscription (authenticated, active, pending) or a grace period. The daily windows give
 * one email per org; the idempotency key covers a second run on the same day.
 */
export async function sendTrialEmails(db: DbOrTx, mailer: Mailer, appOrigin: string, now = new Date()): Promise<TrialEmailResult> {
  const pick = (fromDays: number, toDays: number) =>
    db.execute<{ id: string; trial_ends_at: Date | string }>(sql`
      select o.id, o.trial_ends_at
        from control.orgs o
       where o.plan = 'free'
         and o.trial_ends_at >  ${now.toISOString()}::timestamptz + make_interval(days => ${fromDays})
         and o.trial_ends_at <= ${now.toISOString()}::timestamptz + make_interval(days => ${toDays})
         and (o.plan_grace_until is null or o.plan_grace_until <= ${now.toISOString()}::timestamptz)
         and not exists (
           select 1 from control.billing_subscriptions s
            where s.org_id = o.id and s.status in ('authenticated','active','pending'))`);

  const result: TrialEmailResult = { trial_ending: 0, trial_ended: 0 };
  for (const o of await pick(3, 4)) {
    const endsAt = new Date(o.trial_ends_at);
    const sent = await mailer.send(await ownerEmails(db, o.id), trialEndingEmail({ appOrigin, endsAt }), `trial-ending:${o.id}:${endsAt.toISOString()}`);
    if (sent) result.trial_ending++;
  }
  for (const o of await pick(-1, 0)) {
    const endsAt = new Date(o.trial_ends_at);
    const sent = await mailer.send(await ownerEmails(db, o.id), trialEndedEmail({ appOrigin }), `trial-ended:${o.id}:${endsAt.toISOString()}`);
    if (sent) result.trial_ended++;
  }
  return result;
}

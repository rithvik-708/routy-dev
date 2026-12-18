/**
 * DB-11 emails against a real database (spec 2.11, 2.16): who gets the trial emails, the
 * webhook's after-commit emails and the owner lookup. A recording mailer stands in for Resend.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import type { EmailContent } from "@/lib/emails";
import { ensureAccount } from "@/server/account";
import { type SubscriptionStatus, handleWebhook } from "@/server/billing-service";
import type { Mailer } from "@/server/email";
import { type BillingTransition, ownerEmails, sendBillingEmail, sendTrialEmails } from "@/server/emails-service";
import { runDailyMaintenance } from "@/server/maintenance";

const URL_ = process.env.TEST_DASHBOARD_DATABASE_URL;
const APP = "https://app.routy.test";
const DAY = 86_400_000;
// Far from today, so orgs other tests (or e2e runs) left in the database never fall in the windows.
const NOW = new Date("2031-03-10T03:30:00Z");

describe.skipIf(!URL_)("DB-11 emails (database)", () => {
  let client: postgres.Sql;
  let db: Db;
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const subIds: string[] = [];
  const sent: { to: string[]; subject: string; key: string }[] = [];
  const mailer: Mailer = {
    async send(to: string[], email: EmailContent, key: string) {
      sent.push({ to, subject: email.subject, key });
      return true;
    },
  };

  async function orgWithTrial(label: string, trialEndsAt: Date, sub?: SubscriptionStatus) {
    const id = randomUUID();
    userIds.push(id);
    const email = `${label}-${id.slice(0, 8)}@test.routy.dev`;
    const { orgId } = await ensureAccount(db, { id, email, name: null });
    orgIds.push(orgId);
    await db.update(schema.orgs).set({ trialEndsAt }).where(eq(schema.orgs.id, orgId));
    if (sub) {
      const subId = `sub_${randomBytes(7).toString("hex")}`;
      subIds.push(subId);
      await db.insert(schema.billingSubscriptions).values({ orgId, razorpaySubscriptionId: subId, razorpayPlanId: "p", variant: "list", status: sub });
    }
    return { orgId, email };
  }

  beforeAll(() => {
    client = postgres(URL_!, { max: 4, onnotice: () => {} });
    db = drizzle(client, { schema });
  });
  afterAll(async () => {
    if (subIds.length) await client`delete from control.billing_events where payload->'payload'->'subscription'->'entity'->>'id' in ${client(subIds)}`;
    if (orgIds.length) await db.delete(schema.orgs).where(inArray(schema.orgs.id, orgIds));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await client?.end();
  });

  it("owner emails", async () => {
    const o = await orgWithTrial("owner", new Date(NOW.getTime() + 10 * DAY));
    expect(await ownerEmails(db, o.orgId)).toEqual([o.email]);
  });

  it("trial emails: 3–4 days left → 'ends in 4 days'; ended in the last day → 'ended'; never to subscribers", async () => {
    sent.length = 0;
    const ending = await orgWithTrial("ending", new Date(NOW.getTime() + 3.5 * DAY));
    const ended = await orgWithTrial("ended", new Date(NOW.getTime() - 0.5 * DAY));
    await orgWithTrial("early", new Date(NOW.getTime() + 5 * DAY));
    await orgWithTrial("long-ago", new Date(NOW.getTime() - 2 * DAY));
    await orgWithTrial("subscribed", new Date(NOW.getTime() + 3.5 * DAY), "authenticated");
    const pro = await orgWithTrial("pro", new Date(NOW.getTime() - 0.5 * DAY));
    await db.update(schema.orgs).set({ plan: "pro" }).where(eq(schema.orgs.id, pro.orgId));

    expect(await sendTrialEmails(db, mailer, APP, NOW)).toEqual({ trial_ending: 1, trial_ended: 1 });
    expect(sent).toEqual([
      { to: [ending.email], subject: "Your Routy Pro trial ends in 4 days", key: expect.stringMatching(new RegExp(`^trial-ending:${ending.orgId}:`)) },
      { to: [ended.email], subject: "Your Routy Pro trial has ended", key: expect.stringMatching(new RegExp(`^trial-ended:${ended.orgId}:`)) },
    ]);
    // A second run the same day uses the same keys (Resend sends once).
    const keys = sent.map((s) => s.key);
    sent.length = 0;
    await sendTrialEmails(db, mailer, APP, NOW);
    expect(sent.map((s) => s.key)).toEqual(keys);
  });

  it("daily cron: emails null without a mailer, counts with one", async () => {
    expect((await runDailyMaintenance(db, { now: NOW })).emails).toBeNull();
    const r = await runDailyMaintenance(db, { mailer, appOrigin: APP, now: NOW });
    expect(r.emails).toEqual({ trial_ending: expect.any(Number), trial_ended: expect.any(Number) });
  });

  it("webhook: first activation emails the owner once per event, after the commit", async () => {
    const o = await orgWithTrial("wh-email", new Date(NOW.getTime() + 10 * DAY), "authenticated");
    const subId = subIds.at(-1)!;
    const transitions: BillingTransition[] = [];
    const afterCommit = async (t: BillingTransition) => {
      transitions.push(t);
      // The change is visible: the commit happened first.
      const [row] = await db.select({ s: schema.billingSubscriptions.status }).from(schema.billingSubscriptions).where(eq(schema.billingSubscriptions.orgId, t.orgId));
      expect(row.s).toBe("active");
      return sendBillingEmail(db, mailer, t, APP);
    };
    const eventId = `evt_mail_${randomBytes(4).toString("hex")}`;
    const env = {
      event: "subscription.activated",
      created_at: 1_900_000_000,
      payload: { subscription: { entity: { id: subId, plan_id: "p", status: "active", notes: { org_id: o.orgId }, current_end: 1_902_592_000 } } },
    };
    sent.length = 0;
    expect(await handleWebhook(db, eventId, env, { afterCommit })).toBe("processed");
    expect(await handleWebhook(db, eventId, env, { afterCommit })).toBe("duplicate");
    expect(transitions).toHaveLength(1);
    expect(transitions[0]).toMatchObject({ from: "authenticated", to: "active", orgId: o.orgId, currentEnd: new Date(1_902_592_000_000) });
    expect(sent).toEqual([{ to: [o.email], subject: "Your Routy Pro subscription is active", key: `billing:${eventId}` }]);
  });

  it("a failing after-commit step never fails the event", async () => {
    const o = await orgWithTrial("wh-fail", new Date(NOW.getTime() + 10 * DAY), "active");
    const subId = subIds.at(-1)!;
    const eventId = `evt_mail_${randomBytes(4).toString("hex")}`;
    const r = await handleWebhook(
      db,
      eventId,
      { event: "subscription.pending", created_at: 1_900_000_000, payload: { subscription: { entity: { id: subId, plan_id: "p", status: "pending", notes: { org_id: o.orgId } } } } },
      {
        afterCommit: async () => {
          throw new Error("resend down");
        },
      },
    );
    expect(r).toBe("processed");
    const [ev] = await db.select().from(schema.billingEvents).where(eq(schema.billingEvents.eventId, eventId));
    expect(ev.processedAt).not.toBeNull();
  });
});

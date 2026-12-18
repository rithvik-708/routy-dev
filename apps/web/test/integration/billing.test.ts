/**
 * DB-9 against a real database (spec 2.10): subscribe / verify / cancel with a fake Razorpay
 * client, every row of the webhook state machine, idempotency and ordering, founding invites
 * under concurrency, and the founding lapse in the daily cron. No request ever reaches Razorpay.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { FOUNDING_CAP } from "@routy/shared";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { ensureAccount } from "@/server/account";
import { foundingPlacesUsed } from "@/server/admin-service";
import {
  type SubscriptionStatus,
  type WebhookEnvelope,
  getBillingState,
  handleWebhook,
  redeemFoundingInvite,
  requestCancel,
  subscribe,
  switchToFounding,
  verifyCheckout,
} from "@/server/billing-service";
import { UserError } from "@/server/errors";
import { lapseFoundingAfterHalt } from "@/server/maintenance";
import { type RazorpayClient, type RazorpaySubscription, hmacSha256Hex } from "@/server/razorpay";

const URL_ = process.env.TEST_DASHBOARD_DATABASE_URL;
const KEY_SECRET = "rzp_test_secret_routy";
const CFG = { keyId: "rzp_test_id", planIdList: "plan_list", planIdFounding: "plan_founding" };
const DAY = 86_400_000;

describe.skipIf(!URL_)("DB-9 billing (database)", () => {
  let client: postgres.Sql;
  let listener: postgres.Sql;
  let db: Db;
  const notices: Record<string, unknown>[] = [];
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const subIds: string[] = [];
  const codes: string[] = [];

  async function newOrg(label: string) {
    const id = randomUUID();
    userIds.push(id);
    const { orgId } = await ensureAccount(db, { id, email: `${label}-${id.slice(0, 8)}@test.routy.dev`, name: null });
    orgIds.push(orgId);
    return { orgId, userId: id };
  }
  const newSubId = () => {
    const id = `sub_${randomBytes(7).toString("hex")}`;
    subIds.push(id);
    return id;
  };
  /** A fake Razorpay that records calls; `remote` = what fetch reports per id (default created). */
  function fakeRazorpay(remote: Record<string, string | Partial<RazorpaySubscription>> = {}) {
    const calls: { op: string; args: unknown }[] = [];
    const rz: RazorpayClient = {
      async createSubscription(p) {
        calls.push({ op: "create", args: p });
        return { id: newSubId(), plan_id: p.planId, status: "created", short_url: "https://rzp.io/i/test" };
      },
      async fetchSubscription(id) {
        calls.push({ op: "fetch", args: id });
        const r = remote[id];
        return typeof r === "object" ? { id, plan_id: "plan_list", status: "created", ...r } : { id, plan_id: "plan_list", status: r ?? "created" };
      },
      async cancelSubscription(id, atCycleEnd) {
        calls.push({ op: "cancel", args: { id, atCycleEnd } });
        return { id, plan_id: "plan_list", status: atCycleEnd ? "active" : "cancelled" };
      },
    };
    return { rz, calls };
  }
  async function withSub(orgId: string, status: SubscriptionStatus, extra: Partial<typeof schema.billingSubscriptions.$inferInsert> = {}) {
    const id = newSubId();
    await db.insert(schema.billingSubscriptions).values({
      orgId,
      razorpaySubscriptionId: id,
      razorpayPlanId: "plan_list",
      variant: "list",
      status,
      shortUrl: "https://rzp.io/i/test",
      ...extra,
    });
    return id;
  }
  let seq = 0;
  const event = (type: string, entity: Record<string, unknown>, createdAt = 1_800_000_000): [string, WebhookEnvelope] => [
    `evt_${Date.now().toString(36)}${(seq++).toString(36)}${randomBytes(3).toString("hex")}`,
    { entity: "event", event: type, created_at: createdAt, contains: ["subscription"], payload: { subscription: { entity: entity as never } } },
  ];
  const ent = (id: string, orgId: string, extra: Record<string, unknown> = {}) => ({
    id,
    entity: "subscription",
    plan_id: "plan_list",
    status: "active",
    notes: { org_id: orgId },
    current_start: 1_800_000_000,
    current_end: 1_802_592_000,
    short_url: "https://rzp.io/i/test",
    ...extra,
  });
  const orgRow = async (orgId: string) => (await db.select().from(schema.orgs).where(eq(schema.orgs.id, orgId)))[0];
  const subRow = async (orgId: string) =>
    (await db.select().from(schema.billingSubscriptions).where(eq(schema.billingSubscriptions.orgId, orgId)))[0];
  const audits = (orgId: string) =>
    client<{ action: string; actor: string; details: Record<string, unknown> }[]>`
      select action, actor, details from control.audit_log
       where org_id = ${orgId} and (action like 'billing.%' or action = 'invite.used') order by id`;
  const planChanged = async (orgId: string) => {
    await new Promise((r) => setTimeout(r, 120));
    return notices.filter((m) => m.type === "plan_changed" && m.org_id === orgId).length;
  };

  beforeAll(async () => {
    client = postgres(URL_!, { max: 10, onnotice: () => {} });
    listener = postgres(URL_!, { max: 1, onnotice: () => {} });
    db = drizzle(client, { schema });
    await listener.listen("routy_control", (p) => notices.push(JSON.parse(p)));
  });

  afterAll(async () => {
    if (subIds.length) {
      await client`delete from control.billing_events where payload->'payload'->'subscription'->'entity'->>'id' in ${client(subIds)}`;
    }
    if (codes.length) await db.delete(schema.inviteCodes).where(inArray(schema.inviteCodes.code, codes));
    if (orgIds.length) await db.delete(schema.orgs).where(inArray(schema.orgs.id, orgIds));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await listener?.end();
    await client?.end();
  });

  describe("subscribe / verify / cancel", () => {
    it("subscribe during the trial: list plan, start_at = trial end, row + audit; a second call returns it", async () => {
      const who = await newOrg("sub");
      const trialEnd = (await orgRow(who.orgId)).trialEndsAt!;
      const { rz, calls } = fakeRazorpay();
      const first = await subscribe(db, rz, CFG, who);
      expect(first).toMatchObject({ keyId: "rzp_test_id", existing: false });
      expect(calls).toEqual([
        { op: "create", args: { planId: "plan_list", orgId: who.orgId, startAt: Math.floor(trialEnd.getTime() / 1000) } },
      ]);
      expect(await subRow(who.orgId)).toMatchObject({
        razorpaySubscriptionId: first.subscriptionId,
        razorpayPlanId: "plan_list",
        variant: "list",
        status: "created",
        shortUrl: "https://rzp.io/i/test",
      });
      // Checkout not finished, still `created` at Razorpay, same price → the same subscription.
      expect(await subscribe(db, rz, CFG, who)).toEqual({ subscriptionId: first.subscriptionId, keyId: "rzp_test_id", existing: true });
      expect(calls.map((c) => c.op)).toEqual(["create", "fetch"]);
      expect((await audits(who.orgId)).map((a) => [a.action, a.actor])).toEqual([["billing.subscription_created", "user"]]);
    });

    it("founding org (not lapsed) gets the founding plan; no start_at with under an hour of trial", async () => {
      const who = await newOrg("sub-founding");
      await db
        .update(schema.orgs)
        .set({ isFounding: true, trialEndsAt: new Date(Date.now() + 30 * 60_000) })
        .where(eq(schema.orgs.id, who.orgId));
      const { rz, calls } = fakeRazorpay();
      await subscribe(db, rz, CFG, who);
      expect(calls[0].args).toEqual({ planId: "plan_founding", orgId: who.orgId, startAt: undefined });
      expect((await subRow(who.orgId)).variant).toBe("founding");
      await db.update(schema.orgs).set({ isFounding: false }).where(eq(schema.orgs.id, who.orgId));
    });

    it("an unfinished subscription at the wrong price is replaced, and the old one cancelled", async () => {
      const who = await newOrg("sub-reprice");
      const old = await withSub(who.orgId, "created"); // list price
      await db.update(schema.orgs).set({ isFounding: true }).where(eq(schema.orgs.id, who.orgId));
      const { rz, calls } = fakeRazorpay();
      const r = await subscribe(db, rz, CFG, who);
      expect(r.existing).toBe(false);
      expect(calls.map((c) => c.op)).toEqual(["fetch", "create", "cancel"]);
      expect(calls[2].args).toEqual({ id: old, atCycleEnd: false });
      expect(await subRow(who.orgId)).toMatchObject({ razorpaySubscriptionId: r.subscriptionId, variant: "founding", status: "created" });
      // The old subscription's cancelled webhook finds another current subscription: nothing changes.
      const [eid, env] = event("subscription.cancelled", ent(old, who.orgId, { status: "cancelled" }));
      expect(await handleWebhook(db, eid, env)).toBe("skipped");
      expect((await orgRow(who.orgId)).foundingLapsedAt).toBeNull();
      await db.update(schema.orgs).set({ isFounding: false }).where(eq(schema.orgs.id, who.orgId));
    });

    it("an unfinished subscription Razorpay has expired is replaced (nothing to cancel)", async () => {
      const who = await newOrg("sub-expired");
      const old = await withSub(who.orgId, "created");
      const { rz, calls } = fakeRazorpay({ [old]: "expired" });
      const r = await subscribe(db, rz, CFG, who);
      expect(r.existing).toBe(false);
      expect(calls.map((c) => c.op)).toEqual(["fetch", "create"]);
    });

    it("authorised at Razorpay before the webhook arrived: never a second subscription", async () => {
      const who = await newOrg("sub-early");
      const old = await withSub(who.orgId, "created");
      const { rz, calls } = fakeRazorpay({ [old]: "authenticated" });
      expect(await subscribe(db, rz, CFG, who)).toMatchObject({ subscriptionId: old, existing: true });
      expect(calls.map((c) => c.op)).toEqual(["fetch"]);
    });

    it("halted: subscribing again replaces it and cancels the old one at Razorpay", async () => {
      const who = await newOrg("sub-halted");
      const old = await withSub(who.orgId, "halted");
      const { rz, calls } = fakeRazorpay();
      const r = await subscribe(db, rz, CFG, who);
      expect(r.existing).toBe(false);
      expect(calls.map((c) => c.op)).toEqual(["create", "cancel"]);
      expect(calls[1].args).toEqual({ id: old, atCycleEnd: false });
    });

    it("live subscriptions are returned without calling Razorpay", async () => {
      for (const status of ["authenticated", "active", "pending"] as const) {
        const who = await newOrg(`sub-live-${status}`);
        const id = await withSub(who.orgId, status);
        const { rz, calls } = fakeRazorpay();
        expect(await subscribe(db, rz, CFG, who)).toMatchObject({ subscriptionId: id, existing: true });
        expect(calls).toEqual([]);
      }
    });

    it("a cancelled subscription is replaced by a new one; a lapsed founding org pays the list price", async () => {
      const who = await newOrg("resub");
      await db.update(schema.orgs).set({ isFounding: true, foundingLapsedAt: new Date() }).where(eq(schema.orgs.id, who.orgId));
      const old = await withSub(who.orgId, "cancelled");
      const { rz, calls } = fakeRazorpay();
      const r = await subscribe(db, rz, CFG, who);
      expect(r.existing).toBe(false);
      expect(r.subscriptionId).not.toBe(old);
      expect((calls[0].args as { planId: string }).planId).toBe("plan_list");
      expect((await audits(who.orgId))[0].details).toMatchObject({ replaced: old });
      await db.update(schema.orgs).set({ isFounding: false }).where(eq(schema.orgs.id, who.orgId));
    });

    it("verify: the signature uses our stored id; OK → authenticated; bad → error, no change", async () => {
      const who = await newOrg("verify");
      const subId = await withSub(who.orgId, "created");
      const sig = hmacSha256Hex(KEY_SECRET, `pay_1|${subId}`);
      await expect(
        verifyCheckout(db, KEY_SECRET, who, { paymentId: "pay_1", subscriptionId: subId, signature: sig.slice(0, -1) + (sig.endsWith("0") ? "1" : "0") }),
      ).rejects.toBeInstanceOf(UserError);
      // A valid signature for some other subscription id is refused too.
      const other = hmacSha256Hex(KEY_SECRET, "pay_1|sub_other");
      await expect(verifyCheckout(db, KEY_SECRET, who, { paymentId: "pay_1", subscriptionId: "sub_other", signature: other })).rejects.toThrow(
        "couldn't confirm",
      );
      expect((await subRow(who.orgId)).status).toBe("created");
      const r = await verifyCheckout(db, KEY_SECRET, who, { paymentId: "pay_1", subscriptionId: subId, signature: sig });
      expect((await subRow(who.orgId)).status).toBe("authenticated");
      const trialEnd = (await orgRow(who.orgId)).trialEndsAt!;
      expect(r.startsAt.getTime()).toBe(trialEnd.getTime());
    });

    it("verify never moves an active subscription back", async () => {
      const who = await newOrg("verify-active");
      const subId = await withSub(who.orgId, "active");
      await verifyCheckout(db, KEY_SECRET, who, { paymentId: "pay_2", subscriptionId: subId, signature: hmacSha256Hex(KEY_SECRET, `pay_2|${subId}`) });
      expect((await subRow(who.orgId)).status).toBe("active");
    });

    it("cancel: active → at cycle end; authenticated (no cycle yet) → now; twice → refused", async () => {
      const a = await newOrg("cancel-active");
      const aSub = await withSub(a.orgId, "active", { currentEnd: new Date(Date.now() + 10 * DAY) });
      const { rz, calls } = fakeRazorpay();
      expect(await requestCancel(db, rz, a)).toEqual({ atCycleEnd: true });
      expect(calls).toEqual([{ op: "cancel", args: { id: aSub, atCycleEnd: true } }]);
      expect(await subRow(a.orgId)).toMatchObject({ status: "active", cancelAtCycleEnd: true });
      await expect(requestCancel(db, rz, a)).rejects.toThrow("already set to end");
      expect((await audits(a.orgId)).at(-1)).toMatchObject({ action: "billing.cancel_requested", details: { at_cycle_end: true } });

      const b = await newOrg("cancel-auth");
      await withSub(b.orgId, "authenticated");
      expect(await requestCancel(db, rz, b)).toEqual({ atCycleEnd: false });

      const h = await newOrg("cancel-halted");
      await withSub(h.orgId, "halted");
      expect(await requestCancel(db, rz, h)).toEqual({ atCycleEnd: false });

      const c = await newOrg("cancel-none");
      await expect(requestCancel(db, rz, c)).rejects.toThrow("no subscription");
      const d = await newOrg("cancel-done");
      await withSub(d.orgId, "cancelled");
      await expect(requestCancel(db, rz, d)).rejects.toThrow("no subscription");
    });
  });

  describe("webhook state machine (2.10.4)", () => {
    it("authenticated: created → authenticated; org untouched", async () => {
      const { orgId } = await newOrg("wh-auth");
      const id = await withSub(orgId, "created");
      const [eid, env] = event("subscription.authenticated", ent(id, orgId, { status: "authenticated" }));
      expect(await handleWebhook(db, eid, env)).toBe("processed");
      expect((await subRow(orgId)).status).toBe("authenticated");
      expect((await orgRow(orgId)).plan).toBe("free");
      expect(await planChanged(orgId)).toBe(0);
    });

    it.each(["subscription.activated", "subscription.charged", "subscription.resumed"])(
      "%s: active, cycle copied, plan pro, grace cleared, plan_changed, audited as billing",
      async (type) => {
        const { orgId } = await newOrg("wh-active");
        const id = await withSub(orgId, type === "subscription.resumed" ? "halted" : "authenticated");
        await db.update(schema.orgs).set({ planGraceUntil: new Date(Date.now() + DAY) }).where(eq(schema.orgs.id, orgId));
        const [eid, env] = event(type, ent(id, orgId));
        expect(await handleWebhook(db, eid, env)).toBe("processed");
        expect(await subRow(orgId)).toMatchObject({
          status: "active",
          currentStart: new Date(1_800_000_000_000),
          currentEnd: new Date(1_802_592_000_000),
        });
        expect(await orgRow(orgId)).toMatchObject({ plan: "pro", planGraceUntil: null });
        expect(await planChanged(orgId)).toBe(1);
        const [a] = await audits(orgId);
        expect(a).toMatchObject({ action: "billing.status_changed", actor: "billing", details: { event: type, to: "active", plan: "pro" } });
      },
    );

    it("pending: status only (the banner comes from it)", async () => {
      const { orgId } = await newOrg("wh-pending");
      const id = await withSub(orgId, "active");
      await db.update(schema.orgs).set({ plan: "pro" }).where(eq(schema.orgs.id, orgId));
      const [eid, env] = event("subscription.pending", ent(id, orgId, { status: "pending" }));
      await handleWebhook(db, eid, env);
      expect((await subRow(orgId)).status).toBe("pending");
      expect((await orgRow(orgId)).plan).toBe("pro");
      expect(await planChanged(orgId)).toBe(0);
    });

    it("halted: plan free, grace now + 7 days", async () => {
      const { orgId } = await newOrg("wh-halted");
      const id = await withSub(orgId, "pending");
      await db.update(schema.orgs).set({ plan: "pro" }).where(eq(schema.orgs.id, orgId));
      const now = new Date("2026-12-18T00:00:00Z");
      const [eid, env] = event("subscription.halted", ent(id, orgId, { status: "halted" }));
      await handleWebhook(db, eid, env, { now });
      expect((await subRow(orgId)).status).toBe("halted");
      expect(await orgRow(orgId)).toMatchObject({ plan: "free", planGraceUntil: new Date(now.getTime() + 7 * DAY) });
      expect(await planChanged(orgId)).toBe(1);
    });

    it("cancelled: plan free, grace = current_end, founding lapses (founding subscription)", async () => {
      const { orgId } = await newOrg("wh-cancel");
      const id = await withSub(orgId, "active", { variant: "founding", razorpayPlanId: "plan_founding" });
      await db.update(schema.orgs).set({ plan: "pro", isFounding: true }).where(eq(schema.orgs.id, orgId));
      const now = new Date();
      const [eid, env] = event("subscription.cancelled", ent(id, orgId, { status: "cancelled" }));
      await handleWebhook(db, eid, env, { now });
      expect((await subRow(orgId)).status).toBe("cancelled");
      const org = await orgRow(orgId);
      expect(org).toMatchObject({ plan: "free", planGraceUntil: new Date(1_802_592_000_000), isFounding: true });
      expect(org.foundingLapsedAt?.getTime()).toBe(now.getTime());
      expect((await audits(orgId))[0].details).toMatchObject({ founding_lapsed: true, to: "cancelled" });
      await db.update(schema.orgs).set({ isFounding: false }).where(eq(schema.orgs.id, orgId));
    });

    it("cancelling a list-price subscription keeps the founding price", async () => {
      const { orgId } = await newOrg("wh-cancel-list");
      const id = await withSub(orgId, "active");
      await db.update(schema.orgs).set({ plan: "pro", isFounding: true }).where(eq(schema.orgs.id, orgId));
      const [eid, env] = event("subscription.cancelled", ent(id, orgId, { status: "cancelled" }));
      await handleWebhook(db, eid, env);
      expect(await orgRow(orgId)).toMatchObject({ plan: "free", foundingLapsedAt: null });
      expect((await audits(orgId))[0].details).not.toHaveProperty("founding_lapsed");
      await db.update(schema.orgs).set({ isFounding: false }).where(eq(schema.orgs.id, orgId));
    });

    it("cancelled before any cycle: no grace", async () => {
      const { orgId } = await newOrg("wh-cancel-early");
      const id = await withSub(orgId, "authenticated");
      const [eid, env] = event("subscription.cancelled", ent(id, orgId, { status: "cancelled", current_start: null, current_end: null }));
      await handleWebhook(db, eid, env);
      expect(await orgRow(orgId)).toMatchObject({ plan: "free", planGraceUntil: null });
    });

    it.each(["completed", "expired"] as const)("%s: that status, plan free", async (s) => {
      const { orgId } = await newOrg(`wh-${s}`);
      const id = await withSub(orgId, "active");
      await db.update(schema.orgs).set({ plan: "pro" }).where(eq(schema.orgs.id, orgId));
      const [eid, env] = event(`subscription.${s}`, ent(id, orgId, { status: s }));
      await handleWebhook(db, eid, env);
      expect((await subRow(orgId)).status).toBe(s);
      expect((await orgRow(orgId)).plan).toBe("free");
    });

    it("paused, payment.failed and unknown events: stored, processed, nothing changes", async () => {
      const { orgId } = await newOrg("wh-noop");
      const id = await withSub(orgId, "active");
      for (const [type, payload] of [
        ["subscription.paused", { subscription: { entity: ent(id, orgId, { status: "paused" }) } }],
        ["subscription.updated", { subscription: { entity: ent(id, orgId) } }],
        ["payment.failed", { payment: { entity: { id: "pay_x" } } }],
        ["order.paid", {}],
      ] as const) {
        const eid = `evt_noop_${randomBytes(5).toString("hex")}`;
        expect(await handleWebhook(db, eid, { event: type, created_at: 1_800_000_000, payload: payload as never })).toBe("ignored");
        const [row] = await db.select().from(schema.billingEvents).where(eq(schema.billingEvents.eventId, eid));
        expect(row.eventType).toBe(type);
        expect(row.processedAt).not.toBeNull();
        await db.delete(schema.billingEvents).where(eq(schema.billingEvents.eventId, eid));
      }
      expect((await subRow(orgId)).status).toBe("active");
      expect(await audits(orgId)).toEqual([]);
    });

    it("the same event twice (also concurrently) applies once", async () => {
      const { orgId } = await newOrg("wh-dup");
      const id = await withSub(orgId, "authenticated");
      const [eid, env] = event("subscription.activated", ent(id, orgId));
      const results = await Promise.all([handleWebhook(db, eid, env), handleWebhook(db, eid, env)]);
      expect(results.sort()).toEqual(["duplicate", "processed"]);
      expect(await handleWebhook(db, eid, env)).toBe("duplicate");
      expect(await audits(orgId)).toHaveLength(1);
      expect(await planChanged(orgId)).toBe(1);
    });

    it("out of order: a late authenticated never undoes active; an older event is skipped", async () => {
      const { orgId } = await newOrg("wh-order");
      const id = await withSub(orgId, "created");
      const t = 1_800_000_000;
      // Same second (immediate start): activated arrives before authenticated.
      const [e1, activated] = event("subscription.activated", ent(id, orgId), t);
      const [e2, authenticated] = event("subscription.authenticated", ent(id, orgId, { status: "authenticated" }), t);
      await handleWebhook(db, e1, activated);
      expect(await handleWebhook(db, e2, authenticated)).toBe("processed");
      expect((await subRow(orgId)).status).toBe("active");
      // Halted at t+100 applied; a pending from t+50 arrives late → skipped.
      const [e3, halted] = event("subscription.halted", ent(id, orgId, { status: "halted" }), t + 100);
      const [e4, pending] = event("subscription.pending", ent(id, orgId, { status: "pending" }), t + 50);
      await handleWebhook(db, e3, halted);
      expect(await handleWebhook(db, e4, pending)).toBe("skipped");
      expect((await subRow(orgId)).status).toBe("halted");
    });

    it("org from the subscription id when notes are missing; an old subscription's events are skipped", async () => {
      const { orgId } = await newOrg("wh-lookup");
      const id = await withSub(orgId, "authenticated");
      const [e1, env1] = event("subscription.activated", ent(id, orgId, { notes: [] }));
      expect(await handleWebhook(db, e1, env1)).toBe("processed");
      expect((await orgRow(orgId)).plan).toBe("pro");
      const old = newSubId();
      const [e2, env2] = event("subscription.cancelled", ent(old, orgId, { status: "cancelled" }));
      expect(await handleWebhook(db, e2, env2)).toBe("skipped");
      expect((await orgRow(orgId)).plan).toBe("pro");
    });

    it("no org: stored with an error, answered (not retried)", async () => {
      const [eid, env] = event("subscription.activated", ent(newSubId(), randomUUID()));
      expect(await handleWebhook(db, eid, env)).toBe("failed");
      const [row] = await db.select().from(schema.billingEvents).where(eq(schema.billingEvents.eventId, eid));
      expect(row.processedAt).toBeNull();
      expect(row.error).toMatch(/no org/);
    });

    it("an Enterprise org's plan is never moved by Razorpay", async () => {
      const { orgId } = await newOrg("wh-ent");
      const id = await withSub(orgId, "active");
      await db.update(schema.orgs).set({ plan: "enterprise" }).where(eq(schema.orgs.id, orgId));
      const [eid, env] = event("subscription.halted", ent(id, orgId, { status: "halted" }));
      await handleWebhook(db, eid, env);
      expect(await orgRow(orgId)).toMatchObject({ plan: "enterprise", planGraceUntil: null });
      expect((await subRow(orgId)).status).toBe("halted");
    });

    it("getBillingState reflects the effective plan from the view", async () => {
      const { orgId } = await newOrg("wh-state");
      const s = await getBillingState(db, orgId);
      expect(s.effectivePlan).toBe("pro"); // trial
      expect(s.subscription).toBeNull();
    });
  });

  describe("founding invites (2.10.6)", () => {
    const newCode = async () => {
      const code = randomBytes(10)
        .toString("hex")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 10);
      codes.push(code);
      await db.insert(schema.inviteCodes).values({ code, note: "test" });
      return code;
    };

    it("redeems once; used / invalid / already founding", async () => {
      const a = await newOrg("inv-a");
      const b = await newOrg("inv-b");
      const code = await newCode();
      expect(await foundingPlacesUsed(db)).toBeLessThan(FOUNDING_CAP);
      expect(await redeemFoundingInvite(db, a, code)).toBe("ok");
      expect((await orgRow(a.orgId)).isFounding).toBe(true);
      expect(await redeemFoundingInvite(db, a, code)).toBe("yours");
      expect(await redeemFoundingInvite(db, b, code)).toBe("used");
      expect(await redeemFoundingInvite(db, b, "NOPE000000")).toBe("invalid");
      expect(await redeemFoundingInvite(db, a, await newCode())).toBe("already_founding");
      expect(await audits(a.orgId)).toEqual([{ action: "invite.used", actor: "user", details: {} }]);
      expect(await planChanged(a.orgId)).toBe(1);
    });

    it("concurrent redemptions never exceed the cap of 5 (counted from the current total)", async () => {
      const base = await foundingPlacesUsed(db);
      const free = FOUNDING_CAP - base;
      expect(free).toBeGreaterThanOrEqual(0);
      const n = free + 1;
      const orgs = await Promise.all(Array.from({ length: n }, (_, i) => newOrg(`inv-race-${i}`)));
      const inviteCodes = await Promise.all(orgs.map(() => newCode()));
      const results = await Promise.all(orgs.map((o, i) => redeemFoundingInvite(db, o, inviteCodes[i])));
      expect(results.filter((r) => r === "ok")).toHaveLength(free);
      expect(results.filter((r) => r === "full")).toHaveLength(1);
      expect(await foundingPlacesUsed(db)).toBe(FOUNDING_CAP);
    });
  });

  describe("daily cron: founding lapse after halted grace (2.10.4)", () => {
    it("lapses founding subscriptions halted with grace ended or cleared; nothing else", async () => {
      const due = await newOrg("lapse-due");
      const cleared = await newOrg("lapse-cleared");
      const inGrace = await newOrg("lapse-grace");
      const reactivated = await newOrg("lapse-active");
      const listHalted = await newOrg("lapse-list");
      const past = new Date(Date.now() - DAY);
      const future = new Date(Date.now() + DAY);
      const founding = { variant: "founding" as const, razorpayPlanId: "plan_founding" };
      // These orgs are marked founding directly (the cap is enforced at redemption, not by the table).
      for (const [o, grace] of [
        [due, past],
        [cleared, null],
        [inGrace, future],
        [reactivated, past],
        [listHalted, past],
      ] as const) {
        await db.update(schema.orgs).set({ isFounding: true, planGraceUntil: grace }).where(eq(schema.orgs.id, o.orgId));
      }
      await withSub(due.orgId, "halted", founding);
      await withSub(cleared.orgId, "halted", founding);
      await withSub(inGrace.orgId, "halted", founding);
      await withSub(reactivated.orgId, "active", founding);
      await withSub(listHalted.orgId, "halted");
      expect(await lapseFoundingAfterHalt(db)).toBeGreaterThanOrEqual(2);
      expect((await orgRow(due.orgId)).foundingLapsedAt).not.toBeNull();
      expect((await orgRow(cleared.orgId)).foundingLapsedAt).not.toBeNull();
      expect((await orgRow(inGrace.orgId)).foundingLapsedAt).toBeNull();
      expect((await orgRow(reactivated.orgId)).foundingLapsedAt).toBeNull();
      expect((await orgRow(listHalted.orgId)).foundingLapsedAt).toBeNull();
      expect((await audits(due.orgId)).at(-1)).toMatchObject({ actor: "system", details: { founding_lapsed: true } });
      expect(await planChanged(due.orgId)).toBe(1);
      // Idempotent.
      await lapseFoundingAfterHalt(db);
      expect(await audits(due.orgId)).toHaveLength(1);
      await db
        .update(schema.orgs)
        .set({ isFounding: false })
        .where(inArray(schema.orgs.id, [due.orgId, cleared.orgId, inGrace.orgId, reactivated.orgId, listHalted.orgId]));
    });
  });

  describe("switching a list-price subscription to the founding price", () => {
    const SW_CFG = { keyId: "rzp_test_id", planIdFounding: "plan_founding" };
    const founding = (orgId: string, set: Partial<typeof schema.orgs.$inferInsert> = {}) =>
      db.update(schema.orgs).set({ isFounding: true, ...set }).where(eq(schema.orgs.id, orgId));
    const unfound = (orgId: string) => db.update(schema.orgs).set({ isFounding: false }).where(eq(schema.orgs.id, orgId));

    it("active: list ends at its cycle end, founding starts that day; Pro and the founding price survive", async () => {
      const who = await newOrg("switch");
      const currentEnd = new Date(Math.floor((Date.now() + 10 * DAY) / 1000) * 1000);
      const old = await withSub(who.orgId, "active", { currentEnd });
      await founding(who.orgId, { plan: "pro" });
      const remote: Record<string, Partial<RazorpaySubscription>> = {};
      const { rz, calls } = fakeRazorpay(remote);

      const r = await switchToFounding(db, rz, SW_CFG, who);
      const startAt = currentEnd.getTime() / 1000;
      expect(r.startsAt).toEqual(currentEnd);
      expect(calls).toEqual([
        { op: "cancel", args: { id: old, atCycleEnd: true } },
        { op: "create", args: { planId: "plan_founding", orgId: who.orgId, startAt, switchFrom: old } },
      ]);
      // Not switched until Checkout confirms: the row still holds the list subscription.
      expect(await subRow(who.orgId)).toMatchObject({ razorpaySubscriptionId: old, cancelAtCycleEnd: true, variant: "list" });

      // Checkout for the new one: verified against Razorpay's notes, then the row moves over.
      const sig = (id: string) => hmacSha256Hex(KEY_SECRET, `pay_sw|${id}`);
      const p = { paymentId: "pay_sw", subscriptionId: r.subscriptionId, signature: sig(r.subscriptionId) };
      await expect(verifyCheckout(db, KEY_SECRET, who, p)).rejects.toThrow("couldn't confirm"); // no Razorpay check → refused
      remote[r.subscriptionId] = { status: "authenticated", plan_id: "plan_founding", notes: { org_id: who.orgId, switch_from: "sub_other" }, start_at: startAt };
      await expect(verifyCheckout(db, KEY_SECRET, who, p, new Date(), { rz, planIdFounding: "plan_founding" })).rejects.toThrow("couldn't confirm");
      remote[r.subscriptionId] = { status: "authenticated", plan_id: "plan_founding", notes: { org_id: who.orgId, switch_from: old }, start_at: startAt };
      await expect(
        verifyCheckout(db, KEY_SECRET, who, { ...p, signature: sig("x") }, new Date(), { rz, planIdFounding: "plan_founding" }),
      ).rejects.toThrow("couldn't confirm");
      expect(await verifyCheckout(db, KEY_SECRET, who, p, new Date(), { rz, planIdFounding: "plan_founding" })).toEqual({
        startsAt: currentEnd,
        switched: true,
      });
      expect(await subRow(who.orgId)).toMatchObject({
        razorpaySubscriptionId: r.subscriptionId,
        razorpayPlanId: "plan_founding",
        variant: "founding",
        status: "authenticated",
        cancelAtCycleEnd: false,
      });

      // The old one's cancellation at its cycle end changes nothing; the new one's activation applies.
      const [e1, cancelled] = event("subscription.cancelled", ent(old, who.orgId, { status: "cancelled" }));
      expect(await handleWebhook(db, e1, cancelled)).toBe("skipped");
      expect(await orgRow(who.orgId)).toMatchObject({ plan: "pro", foundingLapsedAt: null });
      const [e2, activated] = event("subscription.activated", ent(r.subscriptionId, who.orgId, { plan_id: "plan_founding" }));
      expect(await handleWebhook(db, e2, activated)).toBe("processed");
      expect((await subRow(who.orgId)).status).toBe("active");
      await unfound(who.orgId);
    });

    it("abandoned Checkout: running it again doesn't cancel twice", async () => {
      const who = await newOrg("switch-resume");
      await withSub(who.orgId, "active", { currentEnd: new Date(Date.now() + 5 * DAY), cancelAtCycleEnd: true });
      await founding(who.orgId);
      const { rz, calls } = fakeRazorpay();
      await switchToFounding(db, rz, SW_CFG, who);
      expect(calls.map((c) => c.op)).toEqual(["create"]);
      await unfound(who.orgId);
    });

    it("in the trial (authenticated, nothing charged): the list one is cancelled now; founding starts at the trial end", async () => {
      const who = await newOrg("switch-trial");
      const old = await withSub(who.orgId, "authenticated");
      await founding(who.orgId);
      const trialEnd = (await orgRow(who.orgId)).trialEndsAt!;
      const { rz, calls } = fakeRazorpay();
      await switchToFounding(db, rz, SW_CFG, who);
      expect(calls[0]).toEqual({ op: "cancel", args: { id: old, atCycleEnd: false } });
      expect((calls[1].args as { startAt: number }).startAt).toBe(Math.floor(trialEnd.getTime() / 1000));
      await unfound(who.orgId);
    });

    it("refused for non-founding orgs and for a founding subscription", async () => {
      const a = await newOrg("switch-no");
      await withSub(a.orgId, "active", { currentEnd: new Date(Date.now() + 5 * DAY) });
      const b = await newOrg("switch-already");
      await withSub(b.orgId, "active", { currentEnd: new Date(Date.now() + 5 * DAY), variant: "founding" });
      await founding(b.orgId);
      const { rz, calls } = fakeRazorpay();
      await expect(switchToFounding(db, rz, SW_CFG, a)).rejects.toThrow("no list-price subscription");
      await expect(switchToFounding(db, rz, SW_CFG, b)).rejects.toThrow("no list-price subscription");
      expect(calls).toEqual([]);
      await unfound(b.orgId);
    });

    /** An active list subscription with a switch started (Checkout opened for the founding one). */
    async function switching(label: string) {
      const who = await newOrg(label);
      const currentEnd = new Date(Math.floor((Date.now() + 10 * DAY) / 1000) * 1000);
      const old = await withSub(who.orgId, "active", { currentEnd });
      await founding(who.orgId, { plan: "pro" });
      const remote: Record<string, Partial<RazorpaySubscription>> = {};
      const { rz } = fakeRazorpay(remote);
      const r = await switchToFounding(db, rz, SW_CFG, who);
      const startAt = currentEnd.getTime() / 1000;
      const notes = { org_id: who.orgId, switch_from: old };
      const newEnt = (extra: Record<string, unknown> = {}) =>
        ent(r.subscriptionId, who.orgId, {
          plan_id: "plan_founding",
          notes,
          status: "authenticated",
          current_start: null,
          current_end: null,
          start_at: startAt,
          ...extra,
        });
      return { who, old, newId: r.subscriptionId, currentEnd, startAt, notes, newEnt, rz, remote };
    }
    const FOUNDING_OPTS = { planIdFounding: "plan_founding" };

    it("the webhook completes a switch the browser never confirmed; a late verify changes nothing", async () => {
      const { who, old, newId, currentEnd, startAt, notes, newEnt, rz, remote } = await switching("switch-webhook");

      const [e1, authenticated] = event("subscription.authenticated", newEnt());
      expect(await handleWebhook(db, e1, authenticated, FOUNDING_OPTS)).toBe("processed");
      expect(await subRow(who.orgId)).toMatchObject({
        razorpaySubscriptionId: newId,
        razorpayPlanId: "plan_founding",
        variant: "founding",
        status: "authenticated",
        cancelAtCycleEnd: false,
        currentEnd, // the paid list month: Pro is kept until then if the founding one is cancelled
      });
      expect(await orgRow(who.orgId)).toMatchObject({ plan: "pro", foundingLapsedAt: null });

      // The browser comes back after the webhook: an ordinary verify of the stored id, no change.
      remote[newId] = { status: "authenticated", plan_id: "plan_founding", notes, start_at: startAt };
      const p = { paymentId: "pay_late", subscriptionId: newId, signature: hmacSha256Hex(KEY_SECRET, `pay_late|${newId}`) };
      const v = await verifyCheckout(db, KEY_SECRET, who, p, new Date(), { rz, planIdFounding: "plan_founding" });
      expect(v.switched).toBe(false);
      expect((await subRow(who.orgId)).status).toBe("authenticated");

      // The old one's cancellation is skipped; the founding one's first charge applies.
      const [e2, cancelled] = event("subscription.cancelled", ent(old, who.orgId, { status: "cancelled" }), 1_800_000_100);
      expect(await handleWebhook(db, e2, cancelled, FOUNDING_OPTS)).toBe("skipped");
      const [e3, activated] = event(
        "subscription.activated",
        newEnt({ status: "active", current_start: startAt, current_end: startAt + 30 * 86_400 }),
        1_800_000_200,
      );
      expect(await handleWebhook(db, e3, activated, FOUNDING_OPTS)).toBe("processed");
      expect(await subRow(who.orgId)).toMatchObject({ status: "active", variant: "founding" });
      expect(await orgRow(who.orgId)).toMatchObject({ plan: "pro", foundingLapsedAt: null, planGraceUntil: null });
      await unfound(who.orgId);
    });

    it("verify after the webhook moved the row: already switched (the verify switch path)", async () => {
      const { who, newId, currentEnd, startAt, notes, newEnt, rz, remote } = await switching("switch-race");
      remote[newId] = { status: "authenticated", plan_id: "plan_founding", notes, start_at: startAt };
      // The browser sent its verify while the row still held the old id; the webhook wins the lock.
      const [e1, authenticated] = event("subscription.authenticated", newEnt());
      const p = { paymentId: "pay_race", subscriptionId: newId, signature: hmacSha256Hex(KEY_SECRET, `pay_race|${newId}`) };
      const [w, v] = await Promise.all([
        handleWebhook(db, e1, authenticated, FOUNDING_OPTS),
        verifyCheckout(db, KEY_SECRET, who, p, new Date(), { rz, planIdFounding: "plan_founding" }),
      ]);
      // Whichever takes the row lock first, verify succeeds and the row ends on the founding one.
      // Verify reports a switch (starting at the list cycle end) unless it read the moved row.
      expect(w).toBe("processed");
      expect(v.switched).toBe(v.startsAt.getTime() === currentEnd.getTime());
      expect(await subRow(who.orgId)).toMatchObject({ razorpaySubscriptionId: newId, variant: "founding", status: "authenticated", currentEnd });
      await unfound(who.orgId);
    });

    it("the old list one cancelled before the founding one is seen: Pro ends at the cycle end, then comes back; the founding price stays", async () => {
      const { who, old, newEnt, startAt, newId } = await switching("switch-late");
      const [e1, cancelled] = event(
        "subscription.cancelled",
        ent(old, who.orgId, { status: "cancelled", current_end: startAt }),
        1_800_000_100,
      );
      expect(await handleWebhook(db, e1, cancelled, FOUNDING_OPTS)).toBe("processed");
      expect(await orgRow(who.orgId)).toMatchObject({ plan: "free", foundingLapsedAt: null });
      const [e2, activated] = event(
        "subscription.activated",
        newEnt({ status: "active", current_start: startAt, current_end: startAt + 30 * 86_400 }),
        1_800_000_200,
      );
      expect(await handleWebhook(db, e2, activated, FOUNDING_OPTS)).toBe("processed");
      expect(await subRow(who.orgId)).toMatchObject({ razorpaySubscriptionId: newId, variant: "founding", status: "active" });
      expect(await orgRow(who.orgId)).toMatchObject({ plan: "pro", planGraceUntil: null, foundingLapsedAt: null });
      await unfound(who.orgId);
    });

    it("never adopted: without the founding plan id, from another subscription, at the list price, or on an event that doesn't prove authorisation", async () => {
      const { who, old, newEnt, notes } = await switching("switch-no-adopt");
      const tries: [string, Record<string, unknown>, { planIdFounding?: string }][] = [
        ["subscription.authenticated", newEnt(), {}],
        ["subscription.authenticated", newEnt({ notes: { ...notes, switch_from: "sub_other" } }), FOUNDING_OPTS],
        ["subscription.authenticated", newEnt({ plan_id: "plan_list" }), FOUNDING_OPTS],
        ["subscription.cancelled", newEnt({ status: "cancelled" }), FOUNDING_OPTS],
        ["subscription.completed", newEnt({ status: "completed" }), FOUNDING_OPTS],
      ];
      for (const [type, entity, opts] of tries) {
        const [eid, env] = event(type, entity);
        expect(await handleWebhook(db, eid, env, opts)).toBe("skipped");
      }
      expect(await subRow(who.orgId)).toMatchObject({ razorpaySubscriptionId: old, variant: "list", status: "active", cancelAtCycleEnd: true });
      expect(await orgRow(who.orgId)).toMatchObject({ plan: "pro", foundingLapsedAt: null });
      await unfound(who.orgId);
    });
  });
});

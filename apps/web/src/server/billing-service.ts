import { FOUNDING_CAP } from "@routy/shared";
import { eq, sql } from "drizzle-orm";
import { billingEvents, billingSubscriptions, inviteCodes, orgs } from "@/db/schema";
import type { Db, DbOrTx } from "@/db/types";
import { lockFounding } from "./admin-ops";
import { foundingPlacesUsed } from "./admin-service";
import { writeAudit } from "./audit";
import { UserError } from "./errors";
import type { BillingTransition } from "./emails-service";
import { notifyControl } from "./notify";
import { type RazorpayClient, type RazorpayConfig, type RazorpaySubscription, checkoutSignatureValid, fromEpoch } from "./razorpay";

/**
 * Billing (spec 2.10): subscribe, Checkout verification, cancel, the webhook state machine and
 * founding invites. Razorpay is injected (RazorpayClient), so tests never reach it.
 * Webhooks are the only thing that moves `orgs.plan` (apart from the admin page).
 */

export type SubscriptionStatus = (typeof billingSubscriptions.$inferSelect)["status"];
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
export const HALTED_GRACE_DAYS = 7;

export interface BillingState {
  org: {
    id: string;
    plan: "free" | "pro" | "enterprise";
    trialEndsAt: Date | null;
    planGraceUntil: Date | null;
    isFounding: boolean;
    foundingLapsedAt: Date | null;
  };
  effectivePlan: "free" | "pro" | "enterprise";
  subscription: {
    razorpaySubscriptionId: string;
    variant: "list" | "founding";
    status: SubscriptionStatus;
    currentStart: Date | null;
    currentEnd: Date | null;
    cancelAtCycleEnd: boolean;
    shortUrl: string | null;
  } | null;
}

export async function getBillingState(db: DbOrTx, orgId: string): Promise<BillingState> {
  const [org] = await db
    .select({
      id: orgs.id,
      plan: orgs.plan,
      trialEndsAt: orgs.trialEndsAt,
      planGraceUntil: orgs.planGraceUntil,
      isFounding: orgs.isFounding,
      foundingLapsedAt: orgs.foundingLapsedAt,
    })
    .from(orgs)
    .where(eq(orgs.id, orgId));
  if (!org) throw new UserError("not_found", "That org doesn't exist.");
  const ep = await db.execute<{ p: BillingState["effectivePlan"] }>(
    sql`select effective_plan as p from control.org_effective_plan where org_id = ${orgId}`,
  );
  const [sub] = await db
    .select({
      razorpaySubscriptionId: billingSubscriptions.razorpaySubscriptionId,
      variant: billingSubscriptions.variant,
      status: billingSubscriptions.status,
      currentStart: billingSubscriptions.currentStart,
      currentEnd: billingSubscriptions.currentEnd,
      cancelAtCycleEnd: billingSubscriptions.cancelAtCycleEnd,
      shortUrl: billingSubscriptions.shortUrl,
    })
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.orgId, orgId));
  return { org, effectivePlan: ep[0]?.p ?? "free", subscription: sub ?? null };
}

/** Founding price while `is_founding` and not lapsed (2.10.3 step 1). */
export function foundingPriceApplies(org: Pick<BillingState["org"], "isFounding" | "foundingLapsedAt">): boolean {
  return org.isFounding && org.foundingLapsedAt === null;
}

/** `start_at` = trial end when more than an hour of trial is left, so nobody pays during the trial. */
export function subscriptionStartAt(trialEndsAt: Date | null, now: Date): number | undefined {
  if (!trialEndsAt || trialEndsAt.getTime() - now.getTime() <= HOUR_MS) return undefined;
  return Math.floor(trialEndsAt.getTime() / 1000);
}

export interface Actor {
  orgId: string;
  userId: string;
}

/** Statuses in which a subscription can still charge or is charging: never replaced. */
export const LIVE_STATUSES: readonly SubscriptionStatus[] = ["authenticated", "active", "pending"];

/**
 * POST /api/billing/subscribe (2.10.3 step 2).
 * - A live subscription (`authenticated`, `active`, `pending`) is returned as is.
 * - A `created` one (Checkout never finished) is reused only while its price is still right
 *   and Razorpay still has it as `created`: a `start_at` subscription expires unused at its
 *   start date, and a founding invite or a lapse changes the price.
 * - Anything else is replaced by a new subscription. An old one that could still charge
 *   (`created`, `halted`) is cancelled at Razorpay after the new row commits, so its
 *   `cancelled` webhook finds a different current subscription and changes nothing.
 * The Razorpay calls happen outside any transaction (the pool is small); the row is written
 * under the org lock, and a racing second click keeps the first row.
 */
export async function subscribe(
  db: Db,
  rz: RazorpayClient,
  cfg: Pick<RazorpayConfig, "keyId" | "planIdList" | "planIdFounding">,
  who: Actor,
  now = new Date(),
): Promise<{ subscriptionId: string; keyId: string; existing: boolean }> {
  const state = await getBillingState(db, who.orgId);
  const old = state.subscription;
  const existing = (id: string) => ({ subscriptionId: id, keyId: cfg.keyId, existing: true });
  if (old && LIVE_STATUSES.includes(old.status)) return existing(old.razorpaySubscriptionId);
  if (state.org.plan === "enterprise") throw new UserError("enterprise", "Your org is on Enterprise. Email us about billing.");

  const variant: "founding" | "list" = foundingPriceApplies(state.org) ? "founding" : "list";
  let cancelOld = old?.status === "halted" ? old.razorpaySubscriptionId : null;
  if (old?.status === "created") {
    const remote = await rz.fetchSubscription(old.razorpaySubscriptionId);
    if (remote.status === "created" && old.variant === variant) return existing(old.razorpaySubscriptionId);
    // Authorised at Razorpay but the webhook hasn't arrived: never start a second one.
    if (remote.status === "authenticated" || remote.status === "active") return existing(old.razorpaySubscriptionId);
    if (remote.status === "created") cancelOld = old.razorpaySubscriptionId;
  }

  const planId = variant === "founding" ? cfg.planIdFounding : cfg.planIdList;
  const startAt = subscriptionStartAt(state.org.trialEndsAt, now);
  const created = await rz.createSubscription({ planId, orgId: who.orgId, startAt });

  const result = await db.transaction(async (tx) => {
    await lockOrg(tx, who.orgId);
    const [again] = await tx
      .select({ id: billingSubscriptions.razorpaySubscriptionId, status: billingSubscriptions.status })
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.orgId, who.orgId));
    const raced = again && (LIVE_STATUSES.includes(again.status) || (again.status === "created" && again.id !== old?.razorpaySubscriptionId));
    if (raced) {
      console.warn(`billing: subscribe race for org ${who.orgId}; ${created.id} left unused`);
      return { ...existing(again.id), raced: true };
    }
    const row = {
      razorpaySubscriptionId: created.id,
      razorpayPlanId: planId,
      variant,
      status: "created" as const,
      currentStart: null,
      currentEnd: null,
      cancelAtCycleEnd: false,
      shortUrl: created.short_url ?? null,
      updatedAt: new Date(),
    };
    await tx
      .insert(billingSubscriptions)
      .values({ orgId: who.orgId, ...row })
      .onConflictDoUpdate({ target: billingSubscriptions.orgId, set: row });
    await writeAudit(tx, {
      orgId: who.orgId,
      userId: who.userId,
      actor: "user",
      action: "billing.subscription_created",
      targetType: "subscription",
      targetId: created.id,
      details: { variant, plan_id: planId, start_at: startAt ?? null, replaced: again?.id ?? null },
    });
    return { subscriptionId: created.id, keyId: cfg.keyId, existing: false, raced: false };
  });

  if (cancelOld && !result.raced) {
    await rz.cancelSubscription(cancelOld, false).catch((e: unknown) => {
      console.warn(`billing: couldn't cancel replaced subscription ${cancelOld}: ${e instanceof Error ? e.message : e}`);
    });
  }
  return { subscriptionId: result.subscriptionId, keyId: result.keyId, existing: result.existing };
}

/**
 * Every billing transaction locks the org row first, then its subscription row, as the webhook
 * does. Writing the subscription row first and then an audit row (whose foreign key share-locks
 * the org) would deadlock against a webhook for the same org.
 */
async function lockOrg(tx: DbOrTx, orgId: string): Promise<void> {
  await tx.select({ id: orgs.id }).from(orgs).where(eq(orgs.id, orgId)).for("update");
}

/** When Pro starts for a subscription just authorised: its cycle start, else the trial end, else now. */
export function proStartsAt(state: Pick<BillingState, "org" | "subscription">, now: Date): Date {
  const cs = state.subscription?.currentStart;
  if (cs) return cs;
  const t = state.org.trialEndsAt;
  return t && t > now ? t : now;
}

/**
 * POST /api/billing/verify (2.10.3 step 4). The signature is checked against the subscription
 * id stored for this org, never trusting the one the browser sent. OK → `created` becomes
 * `authenticated`; activation comes from the webhook.
 *
 * Switching to the founding price: the new subscription isn't stored yet, so its id is
 * accepted only after the signature checks out *and* Razorpay confirms it is ours: notes name
 * this org and the stored subscription as `switch_from`, on the founding plan. Then the row
 * moves to the new subscription.
 */
export async function verifyCheckout(
  db: Db,
  keySecret: string,
  who: Actor,
  p: { paymentId: string; subscriptionId: string; signature: string },
  now = new Date(),
  sw?: { rz: RazorpayClient; planIdFounding: string },
): Promise<{ startsAt: Date; switched: boolean }> {
  const bad = () => new UserError("bad_signature", "We couldn't confirm this payment. If you were charged, email us.");
  const current = (await getBillingState(db, who.orgId)).subscription;
  if (current && current.razorpaySubscriptionId !== p.subscriptionId) {
    if (!sw || !checkoutSignatureValid(keySecret, p.paymentId, p.subscriptionId, p.signature)) throw bad();
    return verifySwitch(db, sw, who, p.subscriptionId, current.razorpaySubscriptionId, now);
  }
  return db.transaction(async (tx) => {
    await lockOrg(tx, who.orgId);
    const [sub] = await tx
      .select({ id: billingSubscriptions.razorpaySubscriptionId, status: billingSubscriptions.status })
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.orgId, who.orgId))
      .for("update");
    if (!sub || sub.id !== p.subscriptionId || !checkoutSignatureValid(keySecret, p.paymentId, sub.id, p.signature)) throw bad();
    if (sub.status === "created") {
      await tx
        .update(billingSubscriptions)
        .set({ status: "authenticated", updatedAt: new Date() })
        .where(eq(billingSubscriptions.orgId, who.orgId));
      await writeAudit(tx, {
        orgId: who.orgId,
        userId: who.userId,
        actor: "user",
        action: "billing.status_changed",
        targetType: "subscription",
        targetId: sub.id,
        details: { source: "checkout", from: "created", to: "authenticated" },
      });
    }
    return { startsAt: proStartsAt(await getBillingState(tx, who.orgId), now), switched: false };
  });
}

async function verifySwitch(
  db: Db,
  sw: { rz: RazorpayClient; planIdFounding: string },
  who: Actor,
  newId: string,
  oldId: string,
  now: Date,
): Promise<{ startsAt: Date; switched: boolean }> {
  const bad = () => new UserError("bad_signature", "We couldn't confirm this payment. If you were charged, email us.");
  const remote = await sw.rz.fetchSubscription(newId);
  const notes = remote.notes && !Array.isArray(remote.notes) ? remote.notes : {};
  const ours =
    remote.id === newId &&
    notes.org_id === who.orgId &&
    notes.switch_from === oldId &&
    remote.plan_id === sw.planIdFounding &&
    (remote.status === "authenticated" || remote.status === "active");
  if (!ours) throw bad();
  return db.transaction(async (tx) => {
    await lockOrg(tx, who.orgId);
    const [row] = await tx
      .select({ id: billingSubscriptions.razorpaySubscriptionId, status: billingSubscriptions.status })
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.orgId, who.orgId))
      .for("update");
    // Already moved over by the webhook (adoption): nothing left to do.
    if (row?.id === newId) return { startsAt: fromEpoch(remote.start_at) ?? now, switched: true };
    if (!row || row.id !== oldId) throw bad();
    await tx
      .update(billingSubscriptions)
      .set({
        razorpaySubscriptionId: newId,
        razorpayPlanId: sw.planIdFounding,
        variant: "founding",
        status: "authenticated",
        // currentEnd stays: the list month is paid until then, so cancelling the founding
        // subscription before it starts still keeps Pro (grace) until that date.
        currentStart: null,
        cancelAtCycleEnd: false,
        shortUrl: remote.short_url ?? null,
        updatedAt: new Date(),
      })
      .where(eq(billingSubscriptions.orgId, who.orgId));
    await writeAudit(tx, {
      orgId: who.orgId,
      userId: who.userId,
      actor: "user",
      action: "billing.status_changed",
      targetType: "subscription",
      targetId: newId,
      details: { source: "checkout", switch_from: oldId, to: "authenticated", variant: "founding" },
    });
    return { startsAt: fromEpoch(remote.start_at) ?? now, switched: true };
  });
}

/**
 * A founding org (price not lapsed) still on a list-price subscription that is `active` or
 * `authenticated` can switch: the list one ends (at its cycle end, or now before the first
 * cycle) and a founding one starts that day. Pro stays on throughout (Emperor, 2026-12-18).
 */
export function switchToFoundingStart(state: Pick<BillingState, "org" | "subscription">, now: Date): number | null {
  const sub = state.subscription;
  if (!foundingPriceApplies(state.org) || !sub || sub.variant !== "list") return null;
  if (sub.status === "active") {
    return sub.currentEnd && sub.currentEnd.getTime() - now.getTime() > HOUR_MS ? Math.floor(sub.currentEnd.getTime() / 1000) : null;
  }
  if (sub.status === "authenticated") return subscriptionStartAt(state.org.trialEndsAt, now) ?? null;
  return null;
}

/**
 * POST /api/billing/switch: cancel the list-price subscription (cycle end; now if it hasn't
 * started) unless that's already requested, then create the founding one starting when the
 * old one ends. The browser opens Checkout for it; verify moves the row over. Abandoning
 * Checkout leaves the old one ending as cancelled; running this again resumes.
 */
export async function switchToFounding(
  db: Db,
  rz: RazorpayClient,
  cfg: Pick<RazorpayConfig, "keyId" | "planIdFounding">,
  who: Actor,
  now = new Date(),
): Promise<{ subscriptionId: string; keyId: string; startsAt: Date }> {
  const state = await getBillingState(db, who.orgId);
  const startAt = switchToFoundingStart(state, now);
  const old = state.subscription;
  if (startAt === null || !old) {
    throw new UserError("cannot_switch", "There's no list-price subscription to switch. Subscribe at the founding price instead.");
  }
  if (!old.cancelAtCycleEnd) {
    const atCycleEnd = old.status === "active";
    await rz.cancelSubscription(old.razorpaySubscriptionId, atCycleEnd);
    await db.transaction(async (tx) => {
      await lockOrg(tx, who.orgId);
      await tx
        .update(billingSubscriptions)
        .set({ cancelAtCycleEnd: true, updatedAt: new Date() })
        .where(eq(billingSubscriptions.orgId, who.orgId));
      await writeAudit(tx, {
        orgId: who.orgId,
        userId: who.userId,
        actor: "user",
        action: "billing.cancel_requested",
        targetType: "subscription",
        targetId: old.razorpaySubscriptionId,
        details: { at_cycle_end: atCycleEnd, status: old.status, reason: "switch_to_founding" },
      });
    });
  }
  const created = await rz.createSubscription({
    planId: cfg.planIdFounding,
    orgId: who.orgId,
    startAt,
    switchFrom: old.razorpaySubscriptionId,
  });
  await db.transaction((tx) =>
    writeAudit(tx, {
      orgId: who.orgId,
      userId: who.userId,
      actor: "user",
      action: "billing.subscription_created",
      targetType: "subscription",
      targetId: created.id,
      details: { variant: "founding", plan_id: cfg.planIdFounding, start_at: startAt, switch_from: old.razorpaySubscriptionId },
    }),
  );
  return { subscriptionId: created.id, keyId: cfg.keyId, startsAt: new Date(startAt * 1000) };
}

/** What cancelling does: at the cycle end, or now (no cycle yet, or payments stopped). */
export function cancelMode(status: SubscriptionStatus): "cycle_end" | "now" | null {
  if (status === "active" || status === "pending") return "cycle_end";
  if (status === "created" || status === "authenticated" || status === "halted") return "now";
  return null;
}

/**
 * Cancel (2.10.3 step 5): at the cycle end while a cycle runs (`active`, `pending`). Razorpay
 * refuses a cycle-end cancel before the first cycle (`created`, `authenticated`: nothing has
 * been charged yet), so those are cancelled now, and so is a `halted` one (no cycle is being
 * paid). The webhook does the rest.
 */
export async function requestCancel(db: Db, rz: RazorpayClient, who: Actor): Promise<{ atCycleEnd: boolean }> {
  const { subscription: sub } = await getBillingState(db, who.orgId);
  const mode = sub ? cancelMode(sub.status) : null;
  if (!sub || !mode) throw new UserError("no_subscription", "There's no subscription to cancel.");
  if (sub.cancelAtCycleEnd) throw new UserError("already_cancelled", "This subscription is already set to end.");
  const atCycleEnd = mode === "cycle_end";
  await rz.cancelSubscription(sub.razorpaySubscriptionId, atCycleEnd);
  await db.transaction(async (tx) => {
    await lockOrg(tx, who.orgId);
    await tx
      .update(billingSubscriptions)
      .set({ cancelAtCycleEnd: true, updatedAt: new Date() })
      .where(eq(billingSubscriptions.orgId, who.orgId));
    await writeAudit(tx, {
      orgId: who.orgId,
      userId: who.userId,
      actor: "user",
      action: "billing.cancel_requested",
      targetType: "subscription",
      targetId: sub.razorpaySubscriptionId,
      details: { at_cycle_end: atCycleEnd, status: sub.status },
    });
  });
  return { atCycleEnd };
}

// ---------------------------------------------------------------------------------------------
// Webhooks (2.10.4)

export interface WebhookEnvelope {
  entity?: unknown;
  contains?: unknown;
  event?: unknown;
  created_at?: unknown;
  payload?: { subscription?: { entity?: RazorpaySubscription } } & Record<string, unknown>;
}

export type WebhookOutcome = "processed" | "duplicate" | "skipped" | "ignored" | "failed";

/** A problem retrying won't fix (unknown org, no entity): stored on the event, answered 200. */
class PermanentWebhookError extends Error {}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Plan = BillingState["org"]["plan"];

/** One row of the state machine: the status to set and what happens to the org. */
interface Transition {
  status?: SubscriptionStatus;
  /** Only from these statuses (`authenticated` must not undo `active`). */
  onlyFrom?: SubscriptionStatus[];
  copyCycle?: boolean;
  plan?: Plan;
  grace?: "clear" | "halted" | "current_end";
  lapseFounding?: boolean;
}

export const TRANSITIONS: Record<string, Transition> = {
  "subscription.authenticated": { status: "authenticated", onlyFrom: ["created"] },
  "subscription.activated": { status: "active", copyCycle: true, plan: "pro", grace: "clear" },
  "subscription.charged": { status: "active", copyCycle: true, plan: "pro", grace: "clear" },
  "subscription.resumed": { status: "active", copyCycle: true, plan: "pro", grace: "clear" },
  "subscription.pending": { status: "pending" },
  "subscription.halted": { status: "halted", plan: "free", grace: "halted" },
  "subscription.cancelled": { status: "cancelled", copyCycle: true, plan: "free", grace: "current_end", lapseFounding: true },
  "subscription.completed": { status: "completed", plan: "free" },
  "subscription.expired": { status: "expired", plan: "free" },
  // Paused: keep the status (not in the C4.2 check), log only.
  "subscription.paused": {},
};

/**
 * Stores the event (`on conflict do nothing`), then processes it once: the event row is locked
 * and `processed_at` re-checked inside the processing transaction, so two concurrent deliveries
 * of one event apply once. Returns "failed" for permanent problems (stored in `error`); throws
 * for anything else, so the route answers 500 and Razorpay retries.
 */
export async function handleWebhook(
  db: Db,
  eventId: string,
  envelope: WebhookEnvelope,
  opts: { planIdFounding?: string; now?: Date; afterCommit?: (t: BillingTransition) => Promise<unknown> } = {},
): Promise<WebhookOutcome> {
  const eventType = typeof envelope.event === "string" ? envelope.event.slice(0, 100) : "unknown";
  await db.insert(billingEvents).values({ eventId, eventType, payload: envelope }).onConflictDoNothing();
  let applied: Applied;
  try {
    applied = await db.transaction(async (tx): Promise<Applied> => {
      const [ev] = await tx
        .select({ processedAt: billingEvents.processedAt })
        .from(billingEvents)
        .where(eq(billingEvents.eventId, eventId))
        .for("update");
      if (ev?.processedAt) return { outcome: "duplicate" };
      const r = await applyEvent(tx, eventId, eventType, envelope, opts.planIdFounding, opts.now ?? new Date());
      await tx.update(billingEvents).set({ processedAt: new Date(), error: null }).where(eq(billingEvents.eventId, eventId));
      return r;
    });
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    await db
      .update(billingEvents)
      .set({ error: message })
      .where(eq(billingEvents.eventId, eventId))
      .catch(() => {});
    console.warn(`razorpay webhook ${eventId} (${eventType}) not applied: ${message}`);
    if (!(e instanceof PermanentWebhookError)) throw e;
    return "failed";
  }
  // After the commit (e.g. emails): a failure here never undoes or retries the event.
  if (applied.transition && opts.afterCommit) {
    await opts.afterCommit(applied.transition).catch((e: unknown) => {
      console.error(`razorpay webhook ${eventId}: after-commit step failed: ${e instanceof Error ? e.message : e}`);
    });
  }
  return applied.outcome;
}

interface Applied {
  outcome: WebhookOutcome;
  transition?: BillingTransition;
}

async function applyEvent(
  tx: DbOrTx,
  eventId: string,
  eventType: string,
  env: WebhookEnvelope,
  planIdFounding: string | undefined,
  now: Date,
): Promise<Applied> {
  if (eventType === "payment.failed") {
    console.info(`razorpay webhook ${eventId}: payment.failed (logged only)`);
    return { outcome: "ignored" };
  }
  const t = TRANSITIONS[eventType];
  if (!t) return { outcome: "ignored" }; // unknown or informational (e.g. subscription.updated): stored, 200
  const entity = env.payload?.subscription?.entity;
  if (!entity || typeof entity.id !== "string") throw new PermanentWebhookError("no subscription entity in the payload");

  const orgId = await findOrg(tx, entity);
  if (!orgId) throw new PermanentWebhookError(`no org for subscription ${entity.id}`);
  // Lock order, here and in every billing transaction: the org row, then its subscription row
  // (see lockOrg).
  const [org] = await tx
    .select({ plan: orgs.plan, grace: orgs.planGraceUntil, isFounding: orgs.isFounding, lapsedAt: orgs.foundingLapsedAt })
    .from(orgs)
    .where(eq(orgs.id, orgId))
    .for("update");
  if (!org) throw new PermanentWebhookError(`no org for subscription ${entity.id}`);
  let [sub] = await tx.select().from(billingSubscriptions).where(eq(billingSubscriptions.orgId, orgId)).for("update");

  if (sub && sub.razorpaySubscriptionId !== entity.id) {
    if (!adoptsSwitch(eventType, entity, sub.razorpaySubscriptionId, orgId, planIdFounding)) {
      console.info(`razorpay webhook ${eventId}: ${eventType} for ${entity.id}, not the org's current subscription; skipped`);
      return { outcome: "skipped" };
    }
    // A founding subscription replacing this one (switch), authorised but never confirmed by
    // the browser (tab closed, or Razorpay was slow): move the row over as verify would.
    [sub] = await tx
      .update(billingSubscriptions)
      .set({
        razorpaySubscriptionId: entity.id,
        razorpayPlanId: String(entity.plan_id),
        variant: "founding",
        status: "created",
        currentStart: null,
        cancelAtCycleEnd: false,
        shortUrl: entity.short_url ?? null,
        updatedAt: new Date(),
      })
      .where(eq(billingSubscriptions.orgId, orgId))
      .returning();
    console.info(`razorpay webhook ${eventId}: adopted ${entity.id} (switch to founding)`);
  }
  // Razorpay doesn't promise delivery order. An event older than one already applied to this
  // subscription is stored and skipped (created_at has one-second resolution, so equal = apply).
  const createdAt = typeof env.created_at === "number" ? env.created_at : null;
  if (createdAt !== null && (await newestAppliedAt(tx, entity.id, eventId)) > createdAt) {
    console.info(`razorpay webhook ${eventId}: ${eventType} arrived after a newer event; skipped`);
    return { outcome: "skipped" };
  }
  if (eventType === "subscription.paused") {
    console.info(`razorpay webhook ${eventId}: subscription ${entity.id} paused (logged only)`);
    return { outcome: "ignored" };
  }

  if (!sub) {
    // A subscription we have no row for (e.g. created by hand in Razorpay with notes.org_id).
    [sub] = await tx
      .insert(billingSubscriptions)
      .values({
        orgId,
        razorpaySubscriptionId: entity.id,
        razorpayPlanId: String(entity.plan_id ?? ""),
        variant: planIdFounding && entity.plan_id === planIdFounding ? "founding" : "list",
        status: "created",
        shortUrl: entity.short_url ?? null,
      })
      .returning();
  }

  const fromStatus = sub.status;
  const toStatus = t.status && (!t.onlyFrom || t.onlyFrom.includes(fromStatus)) ? t.status : fromStatus;
  const currentStart = t.copyCycle ? (fromEpoch(entity.current_start) ?? sub.currentStart) : sub.currentStart;
  const currentEnd = t.copyCycle ? (fromEpoch(entity.current_end) ?? sub.currentEnd) : sub.currentEnd;
  await tx
    .update(billingSubscriptions)
    .set({
      status: toStatus,
      currentStart,
      currentEnd,
      shortUrl: entity.short_url ?? sub.shortUrl,
      updatedAt: new Date(),
    })
    .where(eq(billingSubscriptions.orgId, orgId));

  // Orgs: an Enterprise org is never moved by Razorpay events.
  const orgSet: Partial<typeof orgs.$inferInsert> = {};
  if (t.plan && org.plan !== "enterprise") {
    if (org.plan !== t.plan) orgSet.plan = t.plan;
    const grace =
      t.grace === "clear" ? null : t.grace === "halted" ? new Date(now.getTime() + HALTED_GRACE_DAYS * DAY_MS) : t.grace === "current_end" ? currentEnd : undefined;
    if (grace !== undefined && grace?.getTime() !== org.grace?.getTime()) orgSet.planGraceUntil = grace;
  }
  // The founding price ends only with the founding subscription itself (Emperor, 2026-12-18):
  // cancelling a list-price one (e.g. when switching) keeps it.
  if (t.lapseFounding && sub.variant === "founding" && org.isFounding && org.lapsedAt === null) orgSet.foundingLapsedAt = now;
  const orgChanged = Object.keys(orgSet).length > 0;
  if (orgChanged) {
    await tx.update(orgs).set(orgSet).where(eq(orgs.id, orgId));
    await notifyControl(tx, { type: "plan_changed", org_id: orgId });
  }
  if (orgChanged || toStatus !== fromStatus) {
    await writeAudit(tx, {
      orgId,
      userId: null,
      actor: "billing",
      action: "billing.status_changed",
      targetType: "subscription",
      targetId: entity.id,
      details: {
        event: eventType,
        event_id: eventId,
        from: fromStatus,
        to: toStatus,
        ...(orgSet.plan ? { plan: orgSet.plan } : {}),
        ...("planGraceUntil" in orgSet ? { plan_grace_until: orgSet.planGraceUntil?.toISOString() ?? null } : {}),
        ...(orgSet.foundingLapsedAt ? { founding_lapsed: true } : {}),
      },
    });
  }
  const grace = "planGraceUntil" in orgSet ? (orgSet.planGraceUntil ?? null) : org.grace;
  return {
    outcome: "processed",
    transition: {
      eventId,
      orgId,
      subscriptionId: entity.id,
      from: fromStatus,
      to: toStatus,
      graceUntil: grace,
      currentEnd,
      shortUrl: entity.short_url ?? sub.shortUrl,
      foundingPrice: sub.variant === "founding" && org.isFounding && org.lapsedAt === null && !orgSet.foundingLapsedAt,
    },
  };
}

/** Events that prove a subscription was authorised (the customer finished Checkout). */
const AUTHORISED_EVENTS = new Set([
  "subscription.authenticated",
  "subscription.activated",
  "subscription.charged",
  "subscription.pending",
  "subscription.halted",
  "subscription.resumed",
]);

/**
 * A switch's founding subscription takes over the org's row when an event proves it was
 * authorised and its notes name this org and the row's subscription as `switch_from`, on the
 * founding plan. An abandoned attempt (never authorised) never takes over, even if it expires.
 */
function adoptsSwitch(
  eventType: string,
  entity: RazorpaySubscription,
  currentId: string,
  orgId: string,
  planIdFounding: string | undefined,
): boolean {
  const notes = entity.notes && !Array.isArray(entity.notes) ? entity.notes : {};
  return (
    AUTHORISED_EVENTS.has(eventType) &&
    !!planIdFounding &&
    entity.plan_id === planIdFounding &&
    notes.org_id === orgId &&
    notes.switch_from === currentId
  );
}

/** The org: `notes.org_id` when it names an org, else the row holding this subscription id. */
async function findOrg(tx: DbOrTx, entity: RazorpaySubscription): Promise<string | null> {
  const notes = entity.notes && !Array.isArray(entity.notes) ? entity.notes : {};
  const fromNotes = typeof notes.org_id === "string" && UUID_RE.test(notes.org_id) ? notes.org_id : null;
  if (fromNotes) {
    const [o] = await tx.select({ id: orgs.id }).from(orgs).where(eq(orgs.id, fromNotes));
    if (o) return o.id;
  }
  const [s] = await tx
    .select({ orgId: billingSubscriptions.orgId })
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.razorpaySubscriptionId, entity.id));
  return s?.orgId ?? null;
}

/** `created_at` (epoch s) of the newest processed event for this subscription, or 0. */
async function newestAppliedAt(tx: DbOrTx, subscriptionId: string, eventId: string): Promise<number> {
  const rows = await tx.execute<{ t: string | null }>(sql`
    select max((payload->>'created_at')::bigint)::text as t
      from control.billing_events
     where processed_at is not null
       and event_id <> ${eventId}
       and payload->>'created_at' ~ '^[0-9]{1,12}$'
       and payload->'payload'->'subscription'->'entity'->>'id' = ${subscriptionId}`);
  return Number(rows[0]?.t ?? 0);
}

// ---------------------------------------------------------------------------------------------
// Founding invites (2.10.6)

/** `yours`: this org already redeemed the code (the welcome page). */
export type InviteOutcome = "ok" | "yours" | "invalid" | "used" | "already_founding" | "full";
export const INVITE_CODE_RE = /^[A-Z0-9]{10}$/;

/** Read-only pre-check for the invite page (the redemption re-checks everything under the lock). */
export async function inviteStatus(db: DbOrTx, code: string, orgId: string): Promise<InviteOutcome> {
  if (!INVITE_CODE_RE.test(code)) return "invalid";
  const [row] = await db.select({ usedBy: inviteCodes.usedByOrg }).from(inviteCodes).where(eq(inviteCodes.code, code));
  if (!row) return "invalid";
  if (row.usedBy) return row.usedBy === orgId ? "yours" : "used";
  const [org] = await db.select({ f: orgs.isFounding }).from(orgs).where(eq(orgs.id, orgId));
  if (org?.f) return "already_founding";
  if ((await foundingPlacesUsed(db)) >= FOUNDING_CAP) return "full";
  return "ok";
}

/**
 * Redeem a founding invite: under `pg_advisory_xact_lock(hashtext('routy_founding'))`, the code
 * must exist and be unused, the org not founding yet, and fewer than 5 orgs ever founding.
 */
export async function redeemFoundingInvite(db: Db, who: Actor, code: string): Promise<InviteOutcome> {
  if (!INVITE_CODE_RE.test(code)) return "invalid";
  return db.transaction(async (tx) => {
    await lockFounding(tx);
    const [row] = await tx
      .select({ usedBy: inviteCodes.usedByOrg })
      .from(inviteCodes)
      .where(eq(inviteCodes.code, code))
      .for("update");
    if (!row) return "invalid";
    if (row.usedBy) return row.usedBy === who.orgId ? "yours" : "used";
    const [org] = await tx.select({ f: orgs.isFounding }).from(orgs).where(eq(orgs.id, who.orgId)).for("update");
    if (!org) return "invalid";
    if (org.f) return "already_founding";
    if ((await foundingPlacesUsed(tx)) >= FOUNDING_CAP) return "full";
    await tx.update(orgs).set({ isFounding: true }).where(eq(orgs.id, who.orgId));
    await tx.update(inviteCodes).set({ usedByOrg: who.orgId, usedAt: new Date() }).where(eq(inviteCodes.code, code));
    await notifyControl(tx, { type: "plan_changed", org_id: who.orgId });
    await writeAudit(tx, {
      orgId: who.orgId,
      userId: who.userId,
      actor: "user",
      action: "invite.used",
      targetType: "invite_code",
      targetId: code,
    });
    return "ok";
  });
}

import { PRICES_INR } from "@routy/shared";
import type { Metadata } from "next";
import { CancelSubscriptionButton, SubscribeButton, SwitchToFoundingButton } from "@/components/app/BillingActions";
import { getDb } from "@/db/client";
import { formatDay } from "@/lib/format";
import { razorpayLink } from "@/lib/plan-banner";
import { FREE_FEATURES, PRO_FEATURES, formatInr } from "@/lib/plans-copy";
import { requirePageAccess } from "@/server/access";
import { LIVE_STATUSES, cancelMode, foundingPriceApplies, getBillingState, switchToFoundingStart } from "@/server/billing-service";
import { razorpayConfig } from "@/server/razorpay";

export const metadata: Metadata = { title: "Billing" };

const PLAN_NAME = { free: "Free", pro: "Pro", enterprise: "Enterprise" } as const;
const STATUS_TEXT: Record<string, string> = {
  created: "Checkout not finished",
  authenticated: "Subscribed; the first charge is due",
  active: "Active",
  pending: "Payment failed; Razorpay is retrying",
  halted: "Payment failed; retries stopped",
  cancelled: "Cancelled",
  completed: "Completed",
  expired: "Expired",
};

/** /billing (2.5.10, 2.10): the owner subscribes or cancels; everyone else reads. */
export default async function BillingPage() {
  const access = await requirePageAccess({ role: "member" }, "/billing");
  const state = await getBillingState(getDb(), access.org.id);
  const configured = razorpayConfig(process.env) !== null;
  const isOwner = access.role === "owner";
  const now = new Date();
  const founding = foundingPriceApplies(state.org);
  const price = formatInr(founding ? PRICES_INR.founding : PRICES_INR.pro);
  const sub = state.subscription;
  const live = sub && LIVE_STATUSES.includes(sub.status) ? sub : null;
  const trialLeft = state.org.trialEndsAt && state.org.trialEndsAt > now ? state.org.trialEndsAt : null;
  const canSubscribe = !live && state.org.plan !== "enterprise";
  const mode = sub && sub.status !== "created" && !sub.cancelAtCycleEnd ? cancelMode(sub.status) : null;
  const switchStart = switchToFoundingStart(state, now);
  const payLink = sub?.status === "pending" || sub?.status === "halted" ? razorpayLink(sub.shortUrl) : null;

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-8 px-5 py-10 sm:px-8">
      <h1 className="text-2xl font-bold tracking-tight">Billing</h1>

      <dl className="divide-y divide-line rounded-lg border border-line bg-panel text-sm" data-testid="billing-summary">
        <Row label="Plan">
          {PLAN_NAME[state.effectivePlan]}
          {trialLeft && state.org.plan === "free" && !live && ` (trial until ${formatDay(trialLeft.toISOString())})`}
        </Row>
        {sub && <Row label="Subscription">{STATUS_TEXT[sub.status] ?? sub.status}</Row>}
        {sub?.currentEnd && (
          <Row label={sub.cancelAtCycleEnd || sub.status === "cancelled" ? "Pro until" : "Renews on"}>
            {formatDay(sub.currentEnd.toISOString())}
          </Row>
        )}
        {founding && (
          <Row label="Price">
            {live?.variant === "list"
              ? `${formatInr(PRICES_INR.pro)}/month now; switch below to your founding price of ${price}/month`
              : `${price}/month, founding price, for life`}
          </Row>
        )}
      </dl>

      <section className="grid gap-4 sm:grid-cols-2" aria-label="Plans">
        <div className="rounded-lg border border-sage/40 bg-panel p-5">
          <h2 className="font-semibold">
            Pro <span className="text-muted">· {price}/month</span>
          </h2>
          {founding && <p className="mt-1 text-xs text-sage">Founding price, for life</p>}
          <ul className="mt-3 grid gap-1.5 text-sm text-muted">
            {PRO_FEATURES.map((f) => (
              <li key={f}>✓ {f}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-line bg-panel p-5">
          <h2 className="font-semibold">
            Free <span className="text-muted">· {formatInr(PRICES_INR.free)}</span>
          </h2>
          <ul className="mt-3 grid gap-1.5 text-sm text-muted">
            {FREE_FEATURES.map((f) => (
              <li key={f}>✓ {f}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="grid gap-3" data-testid="billing-actions">
        {!configured ? (
          <p className="text-sm text-muted">Billing isn&apos;t available yet. Your plan and keys keep working.</p>
        ) : !isOwner ? (
          <p className="text-sm text-muted">Only the org owner can change billing.</p>
        ) : (
          <>
            {canSubscribe && (
              <SubscribeButton
                email={access.user.email}
                label={founding ? `Subscribe to Pro: ${price}/month, founding price, for life` : `Subscribe to Pro: ${price}/month`}
              />
            )}
            {trialLeft && canSubscribe && (
              <p className="text-xs text-muted">
                {`You won't be charged before your trial ends on ${formatDay(trialLeft.toISOString())}.`}
              </p>
            )}
            {switchStart !== null && sub && (
              <SwitchToFoundingButton
                email={access.user.email}
                startsOn={new Date(switchStart * 1000).toISOString()}
                price={formatInr(PRICES_INR.founding)}
                resume={sub.cancelAtCycleEnd}
              />
            )}
            {payLink && (
              <a className="w-fit text-sm text-sage underline" href={payLink} target="_blank" rel="noopener noreferrer">
                Update payment method
              </a>
            )}
            {sub && mode && (
              <CancelSubscriptionButton
                ends={
                  (mode === "cycle_end" || sub.status === "authenticated") && sub.currentEnd && sub.currentEnd > now
                    ? sub.currentEnd.toISOString()
                    : sub.status === "halted"
                      ? "now"
                      : "not_started"
                }
                founding={founding && sub.variant === "founding"}
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3 px-4 py-3">
      <dt className="text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { formatDay } from "@/lib/format";

const CHECKOUT_JS = "https://checkout.razorpay.com/v1/checkout.js";
/** The landing's emerald (globals.css --color-emerald). */
const THEME_COLOR = "#29835e";

interface CheckoutResponse {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}
interface RazorpayCheckout {
  open(): void;
  on(event: "payment.failed", cb: (r: { error?: { description?: string } }) => void): void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckout;
  }
}

let checkoutScript: Promise<void> | null = null;
function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  checkoutScript ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = CHECKOUT_JS;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      checkoutScript = null;
      reject(new Error("Couldn't load Razorpay Checkout."));
    };
    document.body.appendChild(s);
  });
  return checkoutScript;
}

async function post<T>(path: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: json as T };
    return { ok: false, error: json?.error?.message ?? "Something went wrong. Try again." };
  } catch {
    return { ok: false, error: "Couldn't reach Routy. Check your connection." };
  }
}

/** Create (or reuse) a subscription at `endpoint`, open Checkout for it, then verify the result. */
function useCheckout(endpoint: string, email: string) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = () =>
    start(async () => {
      setError(null);
      // The switch endpoint also says when the founding price starts.
      const r = await post<{ subscription_id: string; key_id: string; starts_at?: string }>(endpoint, {});
      if (!r.ok) return setError(r.error);
      try {
        await loadCheckout();
      } catch (e) {
        return setError((e as Error).message);
      }
      const Razorpay = window.Razorpay;
      if (!Razorpay) return setError("Couldn't load Razorpay Checkout.");
      const checkout = new Razorpay({
        key: r.data.key_id,
        subscription_id: r.data.subscription_id,
        name: "Routy",
        description: "Routy Pro, monthly",
        prefill: { email },
        theme: { color: THEME_COLOR },
        handler: async (resp: CheckoutResponse) => {
          const v = await post<{ starts_at: string; switched: boolean }>("/api/billing/verify", {
            razorpay_payment_id: resp.razorpay_payment_id,
            razorpay_subscription_id: resp.razorpay_subscription_id,
            razorpay_signature: resp.razorpay_signature,
          });
          if (!v.ok) return setError(v.error);
          // A switch the webhook already completed verifies as an ordinary subscription, so
          // the switch endpoint's own start date is used then.
          const switchStart = v.data.switched ? v.data.starts_at : r.data.starts_at;
          const msg = switchStart
            ? `Done. Your founding price starts ${formatDay(switchStart)}; Pro stays on until then.`
            : `You're subscribed. Pro starts ${formatDay(v.data.starts_at)}.`;
          setDone(msg);
          toast.success(msg);
          router.refresh();
        },
      });
      checkout.on("payment.failed", (f) => setError(f.error?.description ?? "The payment didn't go through."));
      checkout.open();
    });

  return { pending, done, error, open };
}

function Outcome({ done, error }: { done: string | null; error: string | null }) {
  if (done) {
    return (
      <p role="status" className="text-sm text-sage">
        {done}
      </p>
    );
  }
  return error ? (
    <p role="alert" className="text-sm text-danger">
      {error}
    </p>
  ) : null;
}

/** 2.10.3 steps 1–4. */
export function SubscribeButton({ email, label }: { email: string; label: string }) {
  const { pending, done, error, open: subscribe } = useCheckout("/api/billing/subscribe", email);
  return (
    <div className="grid gap-2">
      {!done && (
        <Button variant="primary" size="md" className="w-fit" onClick={subscribe} disabled={pending}>
          {pending ? "Opening Checkout…" : label}
        </Button>
      )}
      <Outcome done={done} error={error} />
    </div>
  );
}

/**
 * A founding org on the list price: the list subscription ends at its cycle end (now, if it
 * hasn't started) and a founding one starts that day, confirmed in Checkout now.
 */
export function SwitchToFoundingButton({ email, startsOn, price, resume }: { email: string; startsOn: string; price: string; resume: boolean }) {
  const { pending, done, error, open: doSwitch } = useCheckout("/api/billing/switch", email);
  if (done) return <Outcome done={done} error={null} />;
  return (
    <div className="grid gap-2">
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="primary" size="md" className="w-fit" disabled={pending}>
            {pending ? "Opening Checkout…" : resume ? "Start the founding price when this subscription ends" : `Switch to the founding price: ${price}/month`}
          </Button>
        </DialogTrigger>
        <DialogContent
          title="Switch to the founding price?"
          description={`Your current subscription ends on ${formatDay(startsOn)} and the founding price of ${price}/month starts that day. Pro stays on throughout. You'll confirm the new subscription with Razorpay now.`}
        >
          <div className="mt-4 flex justify-end gap-2">
            <DialogClose asChild>
              <Button size="sm" variant="ghost">
                Not now
              </Button>
            </DialogClose>
            <DialogClose asChild>
              <Button size="sm" variant="primary" onClick={doSwitch}>
                Continue to Razorpay
              </Button>
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
      <Outcome done={null} error={error} />
    </div>
  );
}

/**
 * 2.10.3 step 5, with the confirm text. `ends`: the paid-until date (cancel at the cycle end),
 * "not_started" or "now" (halted). `founding`: this is the founding subscription, so cancelling
 * ends the founding price (2.10.4; a list-price one keeps it).
 */
export function CancelSubscriptionButton({ ends, founding }: { ends: string; founding: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const until =
    ends === "not_started"
      ? "Your subscription hasn't started yet, so it ends now."
      : ends === "now"
        ? "Your subscription ends now."
        : `Pro stays on until ${formatDay(ends)}.`;
  const description = founding ? `${until} Founding price is lost if you cancel.` : until;
  return (
    <Dialog onOpenChange={() => setError(null)}>
      <DialogTrigger asChild>
        <Button size="sm" className="w-fit">
          Cancel subscription
        </Button>
      </DialogTrigger>
      <DialogContent title="Cancel your subscription?" description={description}>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <DialogClose asChild>
            <Button size="sm" variant="ghost">
              Keep Pro
            </Button>
          </DialogClose>
          <Button
            size="sm"
            className="border-danger/50 text-danger hover:border-danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await post<{ at_cycle_end: boolean }>("/api/billing/cancel", {});
                if (!r.ok) return setError(r.error);
                toast.success(r.data.at_cycle_end ? "Cancelled. Pro stays on until the end of this cycle." : "Cancelled.");
                router.refresh();
              })
            }
          >
            {pending ? "Cancelling…" : "Cancel subscription"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

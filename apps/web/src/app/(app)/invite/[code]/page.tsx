import { FOUNDING_CAP, PRICES_INR } from "@routy/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { getDb } from "@/db/client";
import { FOUNDING_WELCOME, formatInr } from "@/lib/plans-copy";
import { requirePageAccess } from "@/server/access";
import { type InviteOutcome, inviteStatus } from "@/server/billing-service";
import { acceptFoundingInvite } from "./actions";

export const metadata: Metadata = { title: "Founding invite" };

const PRICE = formatInr(PRICES_INR.founding);

const EXPLAIN: Record<Exclude<InviteOutcome, "ok" | "yours">, string> = {
  invalid: "This invite link isn't valid. Check that you copied the whole link.",
  used: "This invite has already been used.",
  already_founding: "Your org is already a founding partner.",
  full: `All ${FOUNDING_CAP} founding places are taken.`,
};

/** /invite/{code} (2.10.6): signed out → login and back (proxy); the owner accepts with one click. */
export default async function InvitePage({ params }: PageProps<"/invite/[code]">) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).trim().toUpperCase();
  const access = await requirePageAccess({ role: "member" }, `/invite/${encodeURIComponent(raw)}`);
  const status = await inviteStatus(getDb(), code, access.org.id);

  return (
    <div className="mx-auto grid w-full max-w-xl gap-5 px-5 py-16 sm:px-8" data-invite={status}>
      {status === "yours" ? (
        <>
          <h1 className="text-2xl font-bold tracking-tight">Welcome, founding partner</h1>
          <p className="text-paper">{FOUNDING_WELCOME}</p>
          <p className="text-sm text-muted">Already subscribed at the list price? Switch on the billing page: Pro stays on, and the founding price starts with your next month.</p>
          <Button asChild variant="primary" size="md" className="w-fit">
            <Link href="/billing">Go to billing</Link>
          </Button>
        </>
      ) : status === "ok" ? (
        <>
          <h1 className="text-2xl font-bold tracking-tight">You&apos;re invited as a founding partner</h1>
          <p className="text-muted">{`Founding partners pay ${PRICE}/month for life while subscribed, instead of ${formatInr(PRICES_INR.pro)}.`}</p>
          {access.role === "owner" ? (
            <form action={acceptFoundingInvite.bind(null, code)}>
              <Button type="submit" variant="primary" size="md">
                Accept founding invite
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted">Ask your org&apos;s owner to open this link.</p>
          )}
        </>
      ) : (
        <>
          <h1 className="text-2xl font-bold tracking-tight">Founding invite</h1>
          <p className="text-muted">{EXPLAIN[status]}</p>
          <Link href="/projects" className="w-fit text-sm text-sage underline">
            Back to your projects
          </Link>
        </>
      )}
    </div>
  );
}

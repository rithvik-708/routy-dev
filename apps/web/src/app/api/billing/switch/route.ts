import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { rejectCrossSite, withAccess } from "@/server/api";
import { NO_STORE, billingConfigOr503, billingErrorResponse } from "@/server/billing-api";
import { switchToFounding } from "@/server/billing-service";
import { httpRazorpayClient } from "@/server/razorpay";

/** Owner only: end the list-price subscription and start a founding one the same day. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  return withAccess({ role: "owner" }, async ({ org, user }) => {
    const cfg = billingConfigOr503();
    if (cfg instanceof NextResponse) return cfg;
    try {
      const r = await switchToFounding(getDb(), httpRazorpayClient(cfg), cfg, { orgId: org.id, userId: user.id });
      return NextResponse.json(
        { subscription_id: r.subscriptionId, key_id: r.keyId, starts_at: r.startsAt.toISOString() },
        { headers: NO_STORE },
      );
    } catch (e) {
      return billingErrorResponse(e, "switch");
    }
  });
}

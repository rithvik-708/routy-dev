import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { rejectCrossSite, withAccess } from "@/server/api";
import { NO_STORE, billingConfigOr503, billingErrorResponse } from "@/server/billing-api";
import { subscribe } from "@/server/billing-service";
import { httpRazorpayClient } from "@/server/razorpay";

/** 2.10.3 step 2 (owner only): create the Razorpay subscription, or return the open one. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  return withAccess({ role: "owner" }, async ({ org, user }) => {
    const cfg = billingConfigOr503();
    if (cfg instanceof NextResponse) return cfg;
    try {
      const r = await subscribe(getDb(), httpRazorpayClient(cfg), cfg, { orgId: org.id, userId: user.id });
      return NextResponse.json({ subscription_id: r.subscriptionId, key_id: r.keyId }, { headers: NO_STORE });
    } catch (e) {
      return billingErrorResponse(e, "subscribe");
    }
  });
}

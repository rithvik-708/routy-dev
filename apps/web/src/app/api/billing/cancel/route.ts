import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { rejectCrossSite, withAccess } from "@/server/api";
import { NO_STORE, billingConfigOr503, billingErrorResponse } from "@/server/billing-api";
import { requestCancel } from "@/server/billing-service";
import { httpRazorpayClient } from "@/server/razorpay";

/** 2.10.3 step 5 (owner only): cancel at the cycle end; the webhook does the rest. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  return withAccess({ role: "owner" }, async ({ org, user }) => {
    const cfg = billingConfigOr503();
    if (cfg instanceof NextResponse) return cfg;
    try {
      const r = await requestCancel(getDb(), httpRazorpayClient(cfg), { orgId: org.id, userId: user.id });
      return NextResponse.json({ ok: true, at_cycle_end: r.atCycleEnd }, { headers: NO_STORE });
    } catch (e) {
      return billingErrorResponse(e, "cancel");
    }
  });
}

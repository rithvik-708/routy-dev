import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { apiError, rejectCrossSite, withAccess } from "@/server/api";
import { NO_STORE, billingConfigOr503, billingErrorResponse } from "@/server/billing-api";
import { verifyCheckout } from "@/server/billing-service";
import { UserError } from "@/server/errors";
import { httpRazorpayClient } from "@/server/razorpay";

const ID = z.string().regex(/^[A-Za-z0-9_]{1,64}$/);
const bodySchema = z.object({
  razorpay_payment_id: ID,
  razorpay_subscription_id: ID,
  razorpay_signature: z.string().regex(/^[0-9a-fA-F]{64}$/),
});

/** 2.10.3 step 4: check the Checkout signature; OK → `authenticated`. Bad → 400 and a log line. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  return withAccess({ role: "owner" }, async ({ org, user }) => {
    const cfg = billingConfigOr503();
    if (cfg instanceof NextResponse) return cfg;
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError(400, "bad_request", "Send the three razorpay_* fields from Checkout.");
    try {
      const r = await verifyCheckout(
        getDb(),
        cfg.keySecret,
        { orgId: org.id, userId: user.id },
        {
          paymentId: parsed.data.razorpay_payment_id,
          subscriptionId: parsed.data.razorpay_subscription_id,
          signature: parsed.data.razorpay_signature,
        },
        new Date(),
        { rz: httpRazorpayClient(cfg), planIdFounding: cfg.planIdFounding },
      );
      return NextResponse.json({ ok: true, starts_at: r.startsAt.toISOString(), switched: r.switched }, { headers: NO_STORE });
    } catch (e) {
      if (e instanceof UserError && e.code === "bad_signature") {
        console.warn(`billing verify: signature check failed for org ${org.id}`);
        return apiError(400, e.code, e.message);
      }
      return billingErrorResponse(e, "verify");
    }
  });
}

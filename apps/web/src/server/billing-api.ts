import "server-only";
import { NextResponse } from "next/server";
import { apiError } from "./api";
import { UserError } from "./errors";
import { RazorpayError, type RazorpayConfig, razorpayConfig } from "./razorpay";

/** The Razorpay config from the environment, or a 503 when billing isn't set up. */
export function billingConfigOr503(): RazorpayConfig | NextResponse {
  const cfg = razorpayConfig(process.env);
  return cfg ?? apiError(503, "billing_unavailable", "Billing isn't available yet.");
}

/** UserError → 409 with its message; RazorpayError → 502 (logged without secrets). */
export function billingErrorResponse(e: unknown, what: string): NextResponse {
  if (e instanceof UserError) return apiError(409, e.code, e.message);
  if (e instanceof RazorpayError) {
    console.error(`billing ${what}: ${e.message}`);
    return apiError(502, "razorpay_error", "Razorpay didn't accept the request. Try again in a minute.");
  }
  throw e;
}

export const NO_STORE = { "cache-control": "private, no-store" };

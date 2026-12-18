"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { requireAccess } from "@/server/access";
import { INVITE_CODE_RE, redeemFoundingInvite } from "@/server/billing-service";

/** Accept a founding invite (2.10.6), owner only; the page then shows the outcome. */
export async function acceptFoundingInvite(code: string): Promise<void> {
  const access = await requireAccess({ role: "owner" });
  if (INVITE_CODE_RE.test(code)) await redeemFoundingInvite(getDb(), { orgId: access.org.id, userId: access.user.id }, code);
  redirect(`/invite/${encodeURIComponent(code)}`);
}

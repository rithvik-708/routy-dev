"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SIGNED_IN_HINT_COOKIE } from "@/lib/supabase/config";
import { getDb } from "@/db/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireAccess } from "@/server/access";
import { revokeCliToken } from "@/server/cli-auth";
import { UserError } from "@/server/errors";

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase?.auth.signOut();
  (await cookies()).delete(SIGNED_IN_HINT_COOKIE);
  redirect("/");
}

/** /account → revoke a CLI session (audit cli_token.revoked). */
export async function revokeCliSessionAction(tokenId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const access = await requireAccess({ role: "member" });
  if (!/^[0-9a-f-]{36}$/.test(tokenId)) return { ok: false, error: "That CLI session doesn't exist." };
  try {
    await revokeCliToken(getDb(), { userId: access.user.id, orgId: access.org.id, tokenId, actor: "user" });
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath("/account");
  return { ok: true };
}

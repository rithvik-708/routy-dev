"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SIGNED_IN_HINT_COOKIE } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase?.auth.signOut();
  (await cookies()).delete(SIGNED_IN_HINT_COOKIE);
  redirect("/");
}

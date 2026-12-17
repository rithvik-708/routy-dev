"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { requireAccess } from "@/server/access";
import { decideDevice } from "@/server/cli-auth";
import { UserError } from "@/server/errors";

async function decide(form: FormData, approve: boolean) {
  const code = String(form.get("code") ?? "");
  const access = await requireAccess({ role: "member" });
  try {
    await decideDevice(getDb(), { userCode: code, userId: access.user.id, orgId: access.org.id, approve });
  } catch (e) {
    if (e instanceof UserError) redirect(`/device?error=${encodeURIComponent(e.code)}`);
    throw e;
  }
  redirect(`/device?done=${approve ? "approved" : "denied"}`);
}

export async function approveDevice(form: FormData) {
  await decide(form, true);
}

export async function denyDevice(form: FormData) {
  await decide(form, false);
}

"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { origins } from "@/lib/origins";
import { getSessionUser, isAdminEmail } from "@/server/access";
import {
  type AdminContext,
  createInviteCode,
  extendedTrialEnd,
  parseDailyLimit,
  setOrgPlan,
  setProjectDailyLimit,
  setTrialEnd,
  trialEndFromDate,
} from "@/server/admin-service";
import { clearGrace, reencryptCredentials, setFounding } from "@/server/admin-ops";
import { UserError } from "@/server/errors";

/**
 * /admin mutations (2.5.11). The page gate doesn't protect server actions, so each one checks
 * ROUTY_ADMIN_EMAILS itself and answers like any other failure for everyone else.
 */
export type AdminResult<T = object> = ({ ok: true; changed?: boolean } & T) | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function asAdmin<T extends object>(label: string, fn: (admin: AdminContext) => Promise<AdminResult<T>>): Promise<AdminResult<T>> {
  const user = await getSessionUser();
  if (!user || !isAdminEmail(user.email)) return { ok: false, error: "Not found." };
  try {
    const result = await fn({ userId: user.id });
    if (result.ok) revalidatePath("/admin");
    return result;
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error(`admin ${label} failed:`, e instanceof Error ? e.message : e);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}

function checkId(id: string, what: string) {
  if (!UUID.test(id)) throw new UserError("not_found", `That ${what} doesn't exist.`);
}

export async function setOrgPlanAction(input: { orgId: string; plan: string }): Promise<AdminResult> {
  return asAdmin("set plan", async (admin) => {
    checkId(input.orgId, "org");
    return { ok: true, ...(await setOrgPlan(getDb(), admin, input.orgId, input.plan)) };
  });
}

export async function setTrialEndAction(
  input: { orgId: string } & ({ extendDays: 7 | 14; currentTrialEnd: string | null } | { date: string }),
): Promise<AdminResult> {
  return asAdmin("set trial end", async (admin) => {
    checkId(input.orgId, "org");
    let end: Date;
    if ("date" in input) end = trialEndFromDate(input.date);
    else {
      if (input.extendDays !== 7 && input.extendDays !== 14) throw new UserError("invalid_days", "Extend by 7 or 14 days.");
      end = extendedTrialEnd(input.currentTrialEnd ? new Date(input.currentTrialEnd) : null, input.extendDays);
    }
    return { ok: true, ...(await setTrialEnd(getDb(), admin, input.orgId, end)) };
  });
}

export async function setDailyLimitAction(input: { projectId: string; limit: string }): Promise<AdminResult> {
  return asAdmin("set daily limit", async (admin) => {
    checkId(input.projectId, "project");
    return { ok: true, ...(await setProjectDailyLimit(getDb(), admin, input.projectId, parseDailyLimit(input.limit))) };
  });
}

export async function createInviteAction(input: { note: string }): Promise<AdminResult<{ link: string }>> {
  return asAdmin("create invite", async (admin) => {
    const { code } = await createInviteCode(getDb(), admin, input.note ?? "");
    return { ok: true, link: `${origins().appOrigin}/invite/${code}` };
  });
}

export async function clearGraceAction(input: { orgId: string }): Promise<AdminResult> {
  return asAdmin("clear grace", async (admin) => {
    checkId(input.orgId, "org");
    return { ok: true, ...(await clearGrace(getDb(), admin, input.orgId)) };
  });
}

export async function setFoundingAction(input: { orgId: string; founding: boolean }): Promise<AdminResult> {
  return asAdmin("set founding", async (admin) => {
    checkId(input.orgId, "org");
    return { ok: true, ...(await setFounding(getDb(), admin, input.orgId, input.founding === true)) };
  });
}

export async function reencryptAction(): Promise<AdminResult<{ reencrypted: number; failed: number; projects: number }>> {
  return asAdmin("re-encrypt credentials", async (admin) => {
    const r = await reencryptCredentials(getDb(), admin);
    return { ok: true, changed: r.reencrypted > 0, reencrypted: r.reencrypted, failed: r.failed, projects: r.projects };
  });
}

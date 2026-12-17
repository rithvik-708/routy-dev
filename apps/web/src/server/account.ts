import { TRIAL_DAYS } from "@routy/shared";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { orgMembers, orgs, projects, users } from "@/db/schema";
import type { Db } from "@/db/types";
import { writeAudit } from "./audit";

export interface AuthUser {
  id: string;
  email: string;
  /** Display name from the identity provider, if any. */
  name: string | null;
}

/** "{first name}'s team", or the email's local part (2.3). At most 80 characters. */
export function defaultOrgName(user: Pick<AuthUser, "email" | "name">): string {
  const first = user.name?.trim().split(/\s+/)[0];
  const name = first ? `${first}'s team` : (user.email.split("@")[0] ?? "").trim() || "My team";
  return Array.from(name).slice(0, 80).join("");
}

/**
 * First-sign-in setup, run by /auth/callback on every sign-in (idempotent, 2.3): upserts
 * control.users and updates last_login_at; if the user has no membership yet, creates an org
 * with a 14-day trial, makes the user its owner and audits `org.created`.
 * A per-user advisory lock keeps two concurrent callbacks from creating two orgs.
 */
export async function ensureAccount(
  db: Db,
  user: AuthUser,
): Promise<{ orgId: string; orgCreated: boolean; hasProjects: boolean }> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`routy_signup:${user.id}`}, 0))`);

    await tx
      .insert(users)
      .values({ id: user.id, email: user.email, name: user.name, lastLoginAt: sql`now()` })
      .onConflictDoUpdate({
        target: users.id,
        set: { email: user.email, name: sql`coalesce(excluded.name, ${users.name})`, lastLoginAt: sql`now()` },
      });

    const [member] = await tx
      .select({ orgId: orgMembers.orgId })
      .from(orgMembers)
      .where(eq(orgMembers.userId, user.id))
      .orderBy(asc(orgMembers.createdAt))
      .limit(1);

    let orgId = member?.orgId;
    let orgCreated = false;
    if (!orgId) {
      const [org] = await tx
        .insert(orgs)
        .values({ name: defaultOrgName(user), trialEndsAt: sql`now() + make_interval(days => ${TRIAL_DAYS})` })
        .returning({ id: orgs.id });
      orgId = org!.id;
      await tx.insert(orgMembers).values({ orgId, userId: user.id, role: "owner" });
      await writeAudit(tx, {
        orgId,
        userId: user.id,
        actor: "user",
        action: "org.created",
        targetType: "org",
        targetId: orgId,
        details: { trial_days: TRIAL_DAYS },
      });
      orgCreated = true;
    }

    const [project] = await tx
      .select({ id: projects.id })
      .from(projects)
      .innerJoin(orgMembers, eq(orgMembers.orgId, projects.orgId))
      .where(and(eq(orgMembers.userId, user.id), isNull(projects.deletedAt)))
      .limit(1);

    return { orgId, orgCreated, hasProjects: Boolean(project) };
  });
}

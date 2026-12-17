import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { orgs, users } from "@/db/schema";
import { cliJson, withCli } from "@/server/cli-api";
import { effectivePlan } from "@/server/projects-service";

/** GET /api/cli/me (2.12.3). */
export async function GET(request: Request) {
  return withCli(request, { role: "member" }, async ({ principal, org }) => {
    const db = getDb();
    const [[user], [o], plan] = await Promise.all([
      db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, principal.userId)),
      db.select({ trialEndsAt: orgs.trialEndsAt }).from(orgs).where(eq(orgs.id, org.id)),
      effectivePlan(db, org.id),
    ]);
    return cliJson({
      user: user,
      org: { id: org.id, name: org.name, effective_plan: plan, trial_ends_at: o?.trialEndsAt ? new Date(o.trialEndsAt as unknown as string).toISOString() : null },
    });
  });
}

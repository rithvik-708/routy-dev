import { ENVIRONMENTS, type Plan, projectLimit } from "@routy/shared";
import { and, count, eq, isNull, like, sql } from "drizzle-orm";
import { environments, orgEffectivePlan, projects } from "@/db/schema";
import type { Db, DbOrTx } from "@/db/types";
import { PROJECT_SLUG_RE, slugify } from "@/lib/slug";
import { writeAudit } from "./audit";
import { UserError } from "./errors";
import { notifyControl } from "./notify";

export { PROJECT_SLUG_RE, slugify };

export async function effectivePlan(db: DbOrTx, orgId: string): Promise<Plan> {
  const [row] = await db.select({ plan: orgEffectivePlan.effectivePlan }).from(orgEffectivePlan).where(eq(orgEffectivePlan.orgId, orgId));
  return row?.plan ?? "free";
}

export async function liveProjectCount(db: DbOrTx, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(projects)
    .where(and(eq(projects.orgId, orgId), isNull(projects.deletedAt)));
  return row?.n ?? 0;
}

/** C8: how many more projects the org may create; null = unlimited. */
export async function projectAllowance(db: DbOrTx, orgId: string): Promise<{ plan: Plan; limit: number | null; used: number }> {
  const plan = await effectivePlan(db, orgId);
  return { plan, limit: projectLimit(plan), used: await liveProjectCount(db, orgId) };
}

/** 2.5.1's text on Free; on Pro (3 projects) there is nothing to upgrade to but Enterprise. */
export function planLimitMessage(limit: number): string {
  if (limit < 3) return `Your plan includes ${limit} project${limit === 1 ? "" : "s"}. Upgrade to Pro for 3.`;
  return `Your plan includes ${limit} projects. Email us for more.`;
}

/**
 * Creates a project and its 3 environments in one transaction (2.5.1): plan check (C8),
 * notifyControl(project_updated), audit project.created. An explicit slug must be free; a
 * derived one gets a numeric suffix if needed.
 */
export async function createProject(
  db: Db,
  input: { orgId: string; userId: string; name: string; slug?: string; actor?: "user" | "cli" },
): Promise<{ id: string; slug: string }> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 60) throw new UserError("invalid_name", "Project names are 1 to 60 characters.");
  const explicit = input.slug?.trim();
  if (explicit !== undefined && explicit !== "" && !PROJECT_SLUG_RE.test(explicit)) {
    throw new UserError("invalid_slug", "Slugs use lowercase letters, digits and dashes (at most 40), and start with a letter or digit.");
  }

  return db.transaction(async (tx) => {
    // Serialise project creation per org so the plan check can't be raced.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`routy_project_create:${input.orgId}`}, 0))`);
    const { limit, used } = await projectAllowance(tx, input.orgId);
    if (limit !== null && used >= limit) throw new UserError("plan_limit", planLimitMessage(limit));

    let slug = explicit || slugify(name);
    const taken = new Set(
      (
        await tx
          .select({ slug: projects.slug })
          .from(projects)
          .where(and(eq(projects.orgId, input.orgId), isNull(projects.deletedAt), like(projects.slug, `${slug}%`)))
      ).map((r) => r.slug),
    );
    if (taken.has(slug)) {
      if (explicit) throw new UserError("slug_taken", `The slug "${slug}" is already used by another project.`);
      const base = slug.slice(0, 36).replace(/-+$/, "");
      let n = 2;
      while (taken.has(`${base}-${n}`)) n++;
      slug = `${base}-${n}`;
    }

    const [project] = await tx.insert(projects).values({ orgId: input.orgId, name, slug }).returning({ id: projects.id });
    const id = project!.id;
    await tx.insert(environments).values(ENVIRONMENTS.map((env) => ({ projectId: id, name: env })));
    await notifyControl(tx, { type: "project_updated", org_id: input.orgId, project_id: id });
    await writeAudit(tx, {
      orgId: input.orgId,
      userId: input.userId,
      actor: input.actor ?? "user",
      action: "project.created",
      targetType: "project",
      targetId: id,
      details: { name, slug },
    });
    return { id, slug };
  });
}

export async function projectEnvironments(db: DbOrTx, projectId: string) {
  return db
    .select({ id: environments.id, name: environments.name, mode: environments.mode })
    .from(environments)
    .where(eq(environments.projectId, projectId));
}

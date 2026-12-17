import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { EnvironmentName } from "@routy/shared";
import { environments, projects } from "@/db/schema";
import type { Db } from "@/db/types";

export interface ProjectSummary {
  id: string;
  slug: string;
  name: string;
  modes: Partial<Record<EnvironmentName, "shadow" | "auto" | "passthrough">>;
}

/** The org's live projects (not deleted), oldest first, with each environment's mode. */
export async function listOrgProjects(db: Db, orgId: string): Promise<ProjectSummary[]> {
  const rows = await db
    .select({ id: projects.id, slug: projects.slug, name: projects.name })
    .from(projects)
    .where(and(eq(projects.orgId, orgId), isNull(projects.deletedAt)))
    .orderBy(asc(projects.createdAt));
  if (rows.length === 0) return [];
  const envs = await db
    .select({ projectId: environments.projectId, name: environments.name, mode: environments.mode })
    .from(environments)
    .where(
      inArray(
        environments.projectId,
        rows.map((r) => r.id),
      ),
    );
  return rows.map((r) => {
    const modes: ProjectSummary["modes"] = {};
    for (const e of envs) if (e.projectId === r.id) modes[e.name] = e.mode;
    return { ...r, modes };
  });
}


import { and, asc, eq, isNull } from "drizzle-orm";
import { orgMembers, orgs, projects } from "@/db/schema";
import type { Db } from "@/db/types";

export type Role = "member" | "admin" | "owner";
const RANK: Record<Role, number> = { member: 1, admin: 2, owner: 3 };

export class AccessError extends Error {
  constructor(
    readonly status: 401 | 403 | 404,
    readonly code: "unauthorized" | "forbidden" | "not_found",
    message: string,
  ) {
    super(message);
    this.name = "AccessError";
  }
}

export interface AccessOptions {
  projectId?: string;
  /** Page routes address projects by slug, within the user's current org. */
  projectSlug?: string;
  orgId?: string;
  role: Role;
}

export interface OrgAccess {
  org: { id: string; name: string };
  role: Role;
  project?: { id: string; orgId: string; slug: string; name: string; dailyRequestLimit: number | null };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => new AccessError(404, "not_found", "Not found.");

/**
 * The database half of requireAccess (2.3): membership, then the project if asked for.
 * A project the user can't see (missing, deleted, another org's) is a 404, never a 403.
 * A visible org or project with too low a role is a 403.
 */
export async function resolveAccess(db: Db, userId: string, opts: AccessOptions): Promise<OrgAccess> {
  let orgId = opts.orgId;
  let project: OrgAccess["project"];

  if (orgId !== undefined && !UUID_RE.test(orgId)) throw notFound();

  if (opts.projectId !== undefined || opts.projectSlug !== undefined) {
    if (opts.projectId !== undefined && !UUID_RE.test(opts.projectId)) throw notFound();
    if (opts.projectSlug !== undefined && orgId === undefined) orgId = await currentOrgId(db, userId);
    const where = [isNull(projects.deletedAt), eq(orgMembers.userId, userId)];
    if (opts.projectId !== undefined) where.push(eq(projects.id, opts.projectId));
    if (opts.projectSlug !== undefined) where.push(eq(projects.slug, opts.projectSlug));
    if (orgId !== undefined) where.push(eq(projects.orgId, orgId));
    const [row] = await db
      .select({
        id: projects.id,
        orgId: projects.orgId,
        slug: projects.slug,
        name: projects.name,
        dailyRequestLimit: projects.dailyRequestLimit,
      })
      .from(projects)
      .innerJoin(orgMembers, eq(orgMembers.orgId, projects.orgId))
      .where(and(...where))
      .limit(1);
    if (!row) throw notFound();
    project = row;
    orgId = row.orgId;
  }

  if (orgId === undefined) orgId = await currentOrgId(db, userId);

  const [m] = await db
    .select({ role: orgMembers.role, orgName: orgs.name })
    .from(orgMembers)
    .innerJoin(orgs, eq(orgs.id, orgMembers.orgId))
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId)))
    .limit(1);
  if (!m) throw notFound();
  if (RANK[m.role] < RANK[opts.role]) throw new AccessError(403, "forbidden", "You don't have access to do this.");

  return { org: { id: orgId, name: m.orgName }, role: m.role, project };
}

/** "The current org". v1 has one org per user (2.3); code goes through this one helper anyway. */
export async function currentOrgId(db: Db, userId: string): Promise<string> {
  const [m] = await db
    .select({ orgId: orgMembers.orgId })
    .from(orgMembers)
    .where(eq(orgMembers.userId, userId))
    .orderBy(asc(orgMembers.createdAt))
    .limit(1);
  if (!m) throw notFound();
  return m.orgId;
}

/** ROUTY_ADMIN_EMAILS: comma-separated, case-insensitive. */
export function isAdminEmail(email: string | null | undefined, list = process.env.ROUTY_ADMIN_EMAILS): boolean {
  if (!email || !list) return false;
  const wanted = email.trim().toLowerCase();
  return list
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .some((e) => e.length > 0 && e === wanted);
}

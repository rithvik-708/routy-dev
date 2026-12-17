import { type EnvironmentName, type Plan } from "@routy/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import { apiKeys, environments, projects, providerCredentials } from "@/db/schema";
import type { Db } from "@/db/types";
import { type Mode, type Strategy, MODES, STRATEGIES, routingAvailability } from "@/lib/routing";
import { writeAudit } from "./audit";
import { UserError } from "./errors";
import type { GatewayResult } from "./gateway";
import { notifyControl } from "./notify";

export interface ProjectContext {
  orgId: string;
  projectId: string;
  userId: string;
  actor: "user" | "cli";
}

export interface EnvironmentSettings {
  id: string;
  name: EnvironmentName;
  mode: Mode;
  strategy: Strategy;
  dailySpendCapUsd: number | null;
  updatedAt: string;
}

export async function listEnvironmentSettings(db: Db, projectId: string): Promise<EnvironmentSettings[]> {
  const rows = await db
    .select({
      id: environments.id,
      name: environments.name,
      mode: environments.mode,
      strategy: environments.strategy,
      dailySpendCapUsd: environments.dailySpendCapUsd,
      updatedAt: environments.updatedAt,
    })
    .from(environments)
    .where(eq(environments.projectId, projectId));
  return rows.map((r) => ({
    ...r,
    dailySpendCapUsd: r.dailySpendCapUsd === null ? null : Number(r.dailySpendCapUsd),
    updatedAt: new Date(r.updatedAt as unknown as string).toISOString(),
  }));
}

export interface EnvironmentUpdate {
  environmentId: string;
  mode: Mode;
  strategy: Strategy;
  /** null = no cap */
  dailySpendCapUsd: number | null;
}

const capString = (v: number | null) => (v === null ? null : v.toFixed(2));

/**
 * Routing page save (2.5.6): one transaction updating the row, notifying `environment_updated`
 * and auditing each changed field. Switching to `auto` needs Pro and the gateway's `auto`
 * capability; an environment already on `auto` keeps it (C8: never change mode on a plan drop).
 */
export async function updateEnvironment(
  db: Db,
  ctx: ProjectContext,
  input: EnvironmentUpdate,
  rules: { plan: Plan; gatewayModes: readonly string[] | null },
): Promise<{ changed: boolean }> {
  if (!MODES.includes(input.mode)) throw new UserError("invalid_mode", "Choose a mode.");
  if (!STRATEGIES.includes(input.strategy)) throw new UserError("invalid_strategy", "Choose a strategy.");
  const cap = input.dailySpendCapUsd;
  if (cap !== null && !(Number.isFinite(cap) && cap > 0 && cap < 1e9)) {
    throw new UserError("invalid_cap", "The daily spend cap must be above $0.");
  }

  return db.transaction(async (tx) => {
    const [env] = await tx
      .select({ name: environments.name, mode: environments.mode, strategy: environments.strategy, cap: environments.dailySpendCapUsd })
      .from(environments)
      .where(and(eq(environments.id, input.environmentId), eq(environments.projectId, ctx.projectId)))
      .for("update");
    if (!env) throw new UserError("not_found", "Unknown environment.");

    if (input.mode === "auto" && env.mode !== "auto") {
      const a = routingAvailability(rules.plan, rules.gatewayModes);
      if (!a.enabled) {
        throw new UserError(
          "routing_unavailable",
          a.reason === "upgrade" ? "Routing is a Pro feature. Upgrade to turn it on." : "Routing isn't available yet. We'll tell you when it is.",
        );
      }
    }

    const oldCap = env.cap === null ? null : Number(env.cap);
    const newCap = cap === null ? null : Number(cap.toFixed(2));
    const changes = [
      env.mode !== input.mode && { action: "environment.mode_changed" as const, from: env.mode, to: input.mode },
      env.strategy !== input.strategy && { action: "environment.strategy_changed" as const, from: env.strategy, to: input.strategy },
      oldCap !== newCap && { action: "environment.spend_cap_changed" as const, from: oldCap, to: newCap },
    ].filter((c) => c !== false);
    if (changes.length === 0) return { changed: false };

    await tx
      .update(environments)
      .set({ mode: input.mode, strategy: input.strategy, dailySpendCapUsd: capString(newCap), updatedAt: sql`now()` })
      .where(eq(environments.id, input.environmentId));
    await notifyControl(tx, { type: "environment_updated", org_id: ctx.orgId, project_id: ctx.projectId });
    for (const c of changes) {
      await writeAudit(tx, {
        orgId: ctx.orgId,
        userId: ctx.userId,
        actor: ctx.actor,
        action: c.action,
        targetType: "environment",
        targetId: input.environmentId,
        details: { environment: env.name, from: c.from, to: c.to },
      });
    }
    return { changed: true };
  });
}

/** Settings → rename (2.5.8). The slug stays fixed in v1. */
export async function renameProject(db: Db, ctx: ProjectContext, rawName: string): Promise<{ changed: boolean }> {
  const name = rawName.trim();
  if (name.length < 1 || name.length > 60) throw new UserError("invalid_name", "Use a name of 1 to 60 characters.");
  return db.transaction(async (tx) => {
    const [p] = await tx
      .select({ name: projects.name })
      .from(projects)
      .where(and(eq(projects.id, ctx.projectId), isNull(projects.deletedAt)))
      .for("update");
    if (!p) throw new UserError("not_found", "Project not found.");
    if (p.name === name) return { changed: false };
    await tx.update(projects).set({ name }).where(eq(projects.id, ctx.projectId));
    await notifyControl(tx, { type: "project_updated", org_id: ctx.orgId, project_id: ctx.projectId });
    await writeAudit(tx, {
      orgId: ctx.orgId,
      userId: ctx.userId,
      actor: ctx.actor,
      action: "project.renamed",
      targetType: "project",
      targetId: ctx.projectId,
      details: { from: p.name, to: name },
    });
    return { changed: true };
  });
}

/**
 * Delete a project (2.5.8, C14): set deleted_at, revoke its keys, disable its credentials,
 * notify `project_deleted` and audit, in one transaction; then ask the gateway to delete the
 * project's telemetry (C12 #7). A failed call is logged, never shown: the gateway's hourly
 * retention job purges deleted projects anyway.
 */
export async function deleteProject(
  db: Db,
  ctx: ProjectContext,
  confirmSlug: string,
  deleteData: (projectId: string) => Promise<GatewayResult<unknown>>,
): Promise<{ keysRevoked: number; credentialsDisabled: number }> {
  const result = await db.transaction(async (tx) => {
    const [p] = await tx
      .select({ name: projects.name, slug: projects.slug })
      .from(projects)
      .where(and(eq(projects.id, ctx.projectId), isNull(projects.deletedAt)))
      .for("update");
    if (!p) throw new UserError("not_found", "Project not found.");
    if (confirmSlug.trim() !== p.slug) throw new UserError("confirm", `Type ${p.slug} to confirm.`);

    await tx.update(projects).set({ deletedAt: sql`now()` }).where(eq(projects.id, ctx.projectId));
    const keys = await tx
      .update(apiKeys)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(apiKeys.projectId, ctx.projectId), isNull(apiKeys.revokedAt)))
      .returning({ id: apiKeys.id });
    const creds = await tx
      .update(providerCredentials)
      .set({ status: "disabled", updatedAt: sql`now()` })
      .where(and(eq(providerCredentials.projectId, ctx.projectId), eq(providerCredentials.status, "active")))
      .returning({ id: providerCredentials.id });
    await notifyControl(tx, { type: "project_deleted", org_id: ctx.orgId, project_id: ctx.projectId });
    await writeAudit(tx, {
      orgId: ctx.orgId,
      userId: ctx.userId,
      actor: ctx.actor,
      action: "project.deleted",
      targetType: "project",
      targetId: ctx.projectId,
      details: { name: p.name, slug: p.slug, keys_revoked: keys.length, credentials_disabled: creds.length },
    });
    return { keysRevoked: keys.length, credentialsDisabled: creds.length };
  });

  try {
    const r = await deleteData(ctx.projectId);
    if (!r.ok) console.error(`gateway: deleting data for project ${ctx.projectId} failed (${r.reason}${r.status ? ` ${r.status}` : ""})`);
  } catch (e) {
    console.error(`gateway: deleting data for project ${ctx.projectId} failed:`, e instanceof Error ? e.message : e);
  }
  return result;
}

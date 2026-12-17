import { type EnvironmentName, displayPrefix, generateApiKey, sha256Hex } from "@routy/shared";
import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { apiKeys, environments, users } from "@/db/schema";
import type { Db } from "@/db/types";
import { writeAudit } from "./audit";
import { UserError } from "./errors";
import { notifyControl } from "./notify";
import { limits } from "./rate-limit";

export const MAX_ACTIVE_KEYS_PER_ENVIRONMENT = 20;

export interface KeyContext {
  orgId: string;
  projectId: string;
  userId: string;
  actor: "user" | "cli";
}

export interface CreatedKey {
  id: string;
  /** The plaintext. Returned once; never stored or logged. */
  key: string;
  environment: EnvironmentName;
  name: string;
  displayPrefix: string;
}

/**
 * Creates a Routy key (2.5.5, C5): at most 20 active per environment; default name
 * "{environment}-key-{n}". Stores only the SHA-256 and the display prefix, notifies
 * api_key_created and audits, all in one transaction.
 */
export async function createApiKey(
  db: Db,
  ctx: KeyContext,
  input: { environment: EnvironmentName; name?: string },
): Promise<CreatedKey> {
  const name = input.name?.trim();
  if (name !== undefined && name !== "" && name.length > 60) throw new UserError("invalid_name", "Key names are at most 60 characters.");
  if (!limits.keyCreate.hit(ctx.userId)) {
    throw new UserError("rate_limited", "You've created a lot of keys in the last hour. Try again later.");
  }

  return db.transaction(async (tx) => {
    const [env] = await tx
      .select({ id: environments.id })
      .from(environments)
      .where(and(eq(environments.projectId, ctx.projectId), eq(environments.name, input.environment)))
      .for("update"); // serialises key creation per environment (cap and default name)
    if (!env) throw new UserError("not_found", "Unknown environment.");

    const [{ active } = { active: 0 }] = await tx
      .select({ active: count() })
      .from(apiKeys)
      .where(and(eq(apiKeys.environmentId, env.id), isNull(apiKeys.revokedAt)));
    if (active >= MAX_ACTIVE_KEYS_PER_ENVIRONMENT) {
      throw new UserError("key_limit", `${input.environment} already has ${MAX_ACTIVE_KEYS_PER_ENVIRONMENT} active keys. Revoke one first.`);
    }
    const [{ all } = { all: 0 }] = await tx.select({ all: count() }).from(apiKeys).where(eq(apiKeys.environmentId, env.id));
    const finalName = name || `${input.environment}-key-${all + 1}`;

    const key = generateApiKey(input.environment);
    const prefix = displayPrefix(key);
    const [row] = await tx
      .insert(apiKeys)
      .values({
        projectId: ctx.projectId,
        environmentId: env.id,
        name: finalName,
        displayPrefix: prefix,
        keyHash: sha256Hex(key),
        createdBy: ctx.userId,
        createdVia: ctx.actor === "cli" ? "cli" : "dashboard",
      })
      .returning({ id: apiKeys.id });
    await notifyControl(tx, { type: "api_key_created", org_id: ctx.orgId, project_id: ctx.projectId });
    await writeAudit(tx, {
      orgId: ctx.orgId,
      userId: ctx.userId,
      actor: ctx.actor,
      action: "api_key.created",
      targetType: "api_key",
      targetId: row!.id,
      details: { environment: input.environment, name: finalName, display_prefix: prefix },
    });
    return { id: row!.id, key, environment: input.environment, name: finalName, displayPrefix: prefix };
  });
}

/** Revoke (2.5.5): revoked_at, notify api_key_revoked with the hash, audit. */
export async function revokeApiKey(db: Db, ctx: KeyContext, keyId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(apiKeys)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(apiKeys.id, keyId), eq(apiKeys.projectId, ctx.projectId), isNull(apiKeys.revokedAt)))
      .returning({ id: apiKeys.id, keyHash: apiKeys.keyHash, name: apiKeys.name, displayPrefix: apiKeys.displayPrefix });
    if (!row) throw new UserError("not_found", "That key is already revoked or doesn't exist.");
    await notifyControl(tx, { type: "api_key_revoked", org_id: ctx.orgId, project_id: ctx.projectId, key_hash: row.keyHash });
    await writeAudit(tx, {
      orgId: ctx.orgId,
      userId: ctx.userId,
      actor: ctx.actor,
      action: "api_key.revoked",
      targetType: "api_key",
      targetId: row.id,
      details: { name: row.name, display_prefix: row.displayPrefix },
    });
  });
}

export interface ApiKeyRow {
  id: string;
  environment: EnvironmentName;
  name: string;
  displayPrefix: string;
  createdBy: string | null;
  createdVia: "dashboard" | "cli";
  createdAt: string;
}

/** Active keys for the keys table (2.5.5). Never selects the hash. */
export async function listApiKeys(db: Db, projectId: string): Promise<ApiKeyRow[]> {
  const rows = await db
    .select({
      id: apiKeys.id,
      environment: environments.name,
      name: apiKeys.name,
      displayPrefix: apiKeys.displayPrefix,
      createdBy: users.email,
      createdVia: apiKeys.createdVia,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .innerJoin(environments, eq(environments.id, apiKeys.environmentId))
    .leftJoin(users, eq(users.id, apiKeys.createdBy))
    .where(and(eq(apiKeys.projectId, projectId), isNull(apiKeys.revokedAt)))
    .orderBy(asc(apiKeys.createdAt));
  return rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt as unknown as string).toISOString() }));
}

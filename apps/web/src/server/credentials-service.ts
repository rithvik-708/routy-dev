import { randomUUID } from "node:crypto";
import {
  type EnvironmentName,
  type MaxTokensField,
  type ProviderId,
  buildVerifyRequest,
  encryptCredential,
  getPreset,
  isProviderId,
  isValidCustomSlug,
  providerDisplayName,
} from "@routy/shared";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { environments, providerCredentials, users } from "@/db/schema";
import type { Db } from "@/db/types";
import { writeAudit } from "./audit";
import { currentCredentialsKey } from "./credentials-key";
import { UserError } from "./errors";
import { notifyControl } from "./notify";
import { limits } from "./rate-limit";
import { UpstreamUrlError, allowPrivateUpstreams, checkCustomBaseUrl, verifyUpstream } from "./upstream";

export interface CredentialContext {
  orgId: string;
  projectId: string;
  userId: string;
  actor: "user" | "cli";
}

export interface NewCredential {
  provider: string;
  /** Custom only; presets use their id. */
  slug?: string;
  /** Custom only. */
  baseUrl?: string;
  /** Custom only; default max_tokens. */
  maxTokensField?: MaxTokensField;
  apiKey: string;
  /** null = all environments. */
  environment: EnvironmentName | null;
  /** "Save anyway" after an unreachable verify. */
  force?: boolean;
}

export type SaveResult =
  | { ok: true; credentialId: string; verified: boolean }
  /** The provider couldn't be reached: the UI offers "Save anyway" (force). */
  | { ok: false; code: "unreachable"; message: string };

export const scopeLabel = (environment: string | null) => environment ?? "All environments";

/** A provider key goes into an HTTP header: printable ASCII only, no spaces. */
function cleanKey(raw: string): string {
  const key = raw.trim();
  if (key.length < 4 || key.length > 4096 || !/^[\x21-\x7e]+$/.test(key)) {
    throw new UserError("invalid_key", "Paste the whole API key: no spaces or line breaks.");
  }
  return key;
}

async function environmentId(db: Db, projectId: string, env: EnvironmentName | null): Promise<string | null> {
  if (env === null) return null;
  const [row] = await db
    .select({ id: environments.id })
    .from(environments)
    .where(and(eq(environments.projectId, projectId), eq(environments.name, env)));
  if (!row) throw new UserError("not_found", "Unknown environment.");
  return row.id;
}

/** Verify per C7 and 2.5.4. Throws UserError for a rejected key or a blocked URL. */
async function verifyKey(
  provider: ProviderId,
  slug: string,
  apiKey: string,
  baseUrl: string | null,
): Promise<{ verified: boolean } | { unreachable: string }> {
  const request = buildVerifyRequest(provider, apiKey, baseUrl ?? undefined);
  if (!request) return { verified: false }; // C7 "none": saved as Not verified
  const name = providerDisplayName(provider, slug);
  const outcome = await verifyUpstream(request, { guarded: provider === "custom" && !allowPrivateUpstreams() });
  switch (outcome.kind) {
    case "verified":
      return { verified: true };
    case "rejected":
      throw new UserError("rejected", `${name} rejected this key. Check it and try again.`);
    case "blocked":
      throw new UserError("blocked_address", "That URL points to a private network address. Use a public https URL.");
    case "unreachable":
      return { unreachable: `Couldn't reach ${name} to check the key (${outcome.detail}).` };
  }
}

function clashMessage(provider: ProviderId, slug: string, environment: string | null): string {
  return `There's already an active ${providerDisplayName(provider, slug)} key for ${scopeLabel(environment)}. Replace it instead.`;
}

const isUniqueViolation = (e: unknown) =>
  typeof e === "object" && e !== null && ((e as { code?: string }).code === "23505" || (e as { cause?: { code?: string } }).cause?.code === "23505");

/**
 * Adds a provider key (2.5.4): validate, verify, then generate the id, encrypt (C6) and insert,
 * with notifyControl(credential_changed) and an audit row in the same transaction. The plaintext
 * exists only in this call's memory.
 */
export async function addCredential(db: Db, ctx: CredentialContext, input: NewCredential): Promise<SaveResult> {
  if (!isProviderId(input.provider)) throw new UserError("invalid_provider", "Choose a provider.");
  const provider = input.provider;
  let slug: string = provider;
  let baseUrl: string | null = null;
  let maxTokensField: MaxTokensField | null = null;
  if (provider === "custom") {
    slug = (input.slug ?? "").trim();
    if (!isValidCustomSlug(slug)) {
      throw new UserError("invalid_slug", "Slugs are 2 to 30 lowercase letters, digits or dashes, and can't be a built-in provider's name.");
    }
    try {
      baseUrl = checkCustomBaseUrl(input.baseUrl ?? "", allowPrivateUpstreams());
    } catch (e) {
      if (e instanceof UpstreamUrlError) throw new UserError("invalid_base_url", e.message);
      throw e;
    }
    maxTokensField = input.maxTokensField ?? "max_tokens";
  }
  const apiKey = cleanKey(input.apiKey);
  const envId = await environmentId(db, ctx.projectId, input.environment);

  const clash = await db
    .select({ id: providerCredentials.id })
    .from(providerCredentials)
    .where(
      and(
        eq(providerCredentials.projectId, ctx.projectId),
        eq(providerCredentials.slug, slug),
        envId === null ? isNull(providerCredentials.environmentId) : eq(providerCredentials.environmentId, envId),
        eq(providerCredentials.status, "active"),
      ),
    )
    .limit(1);
  if (clash.length) throw new UserError("duplicate", clashMessage(provider, slug, input.environment));

  if (!limits.credentialAdd.hit(ctx.userId)) {
    throw new UserError("rate_limited", "You've added a lot of provider keys in the last hour. Try again later.");
  }
  const check = await verifyKey(provider, slug, apiKey, baseUrl);
  if ("unreachable" in check && !input.force) return { ok: false, code: "unreachable", message: check.unreachable };
  const verified = "verified" in check && check.verified;

  const id = randomUUID(); // before encrypting: it is part of the AAD (C6)
  const key = currentCredentialsKey();
  const enc = encryptCredential({ plaintext: apiKey, credentialId: id, projectId: ctx.projectId, keyVersion: key.version, keyB64: key.keyB64 });
  try {
    await db.transaction(async (tx) => {
      await tx.insert(providerCredentials).values({
        id,
        projectId: ctx.projectId,
        environmentId: envId,
        provider,
        slug,
        baseUrl,
        maxTokensField,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        authTag: enc.authTag,
        keyVersion: enc.keyVersion,
        last4: enc.last4,
        lastVerifiedAt: verified ? sql`now()` : null,
        createdBy: ctx.userId,
      });
      await notifyControl(tx, { type: "credential_changed", org_id: ctx.orgId, project_id: ctx.projectId });
      await writeAudit(tx, {
        orgId: ctx.orgId,
        userId: ctx.userId,
        actor: ctx.actor,
        action: "credential.added",
        targetType: "provider_credential",
        targetId: id,
        details: { provider, slug, scope: input.environment ?? "all", last4: enc.last4, verified },
      });
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new UserError("duplicate", clashMessage(provider, slug, input.environment));
    throw e;
  }
  return { ok: true, credentialId: id, verified };
}

async function loadCredential(db: Db, projectId: string, credentialId: string) {
  const [row] = await db
    .select({
      id: providerCredentials.id,
      provider: providerCredentials.provider,
      slug: providerCredentials.slug,
      baseUrl: providerCredentials.baseUrl,
      status: providerCredentials.status,
      last4: providerCredentials.last4,
      environment: environments.name,
    })
    .from(providerCredentials)
    .leftJoin(environments, eq(environments.id, providerCredentials.environmentId))
    .where(and(eq(providerCredentials.id, credentialId), eq(providerCredentials.projectId, projectId)));
  if (!row) throw new UserError("not_found", "That provider key no longer exists.");
  return row;
}

/** Replace key (2.5.4): verify, then re-encrypt on the same id. */
export async function replaceCredential(
  db: Db,
  ctx: CredentialContext,
  input: { credentialId: string; apiKey: string; force?: boolean },
): Promise<SaveResult> {
  const cred = await loadCredential(db, ctx.projectId, input.credentialId);
  const apiKey = cleanKey(input.apiKey);
  if (!limits.credentialAdd.hit(ctx.userId)) {
    throw new UserError("rate_limited", "You've added a lot of provider keys in the last hour. Try again later.");
  }
  const check = await verifyKey(cred.provider, cred.slug, apiKey, cred.baseUrl);
  if ("unreachable" in check && !input.force) return { ok: false, code: "unreachable", message: check.unreachable };
  const verified = "verified" in check && check.verified;

  const key = currentCredentialsKey();
  const enc = encryptCredential({ plaintext: apiKey, credentialId: cred.id, projectId: ctx.projectId, keyVersion: key.version, keyB64: key.keyB64 });
  await db.transaction(async (tx) => {
    await tx
      .update(providerCredentials)
      .set({
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        authTag: enc.authTag,
        keyVersion: enc.keyVersion,
        last4: enc.last4,
        lastVerifiedAt: verified ? sql`now()` : null,
        updatedAt: sql`now()`,
      })
      .where(eq(providerCredentials.id, cred.id));
    await notifyControl(tx, { type: "credential_changed", org_id: ctx.orgId, project_id: ctx.projectId });
    await writeAudit(tx, {
      orgId: ctx.orgId,
      userId: ctx.userId,
      actor: ctx.actor,
      action: "credential.replaced",
      targetType: "provider_credential",
      targetId: cred.id,
      details: { provider: cred.provider, slug: cred.slug, old_last4: cred.last4, last4: enc.last4, verified },
    });
  });
  return { ok: true, credentialId: cred.id, verified };
}

/** Disable / Enable (2.5.4). Enabling can clash with another active key for the same scope. */
export async function setCredentialStatus(db: Db, ctx: CredentialContext, credentialId: string, status: "active" | "disabled") {
  const cred = await loadCredential(db, ctx.projectId, credentialId);
  if (cred.status === status) return;
  try {
    await db.transaction(async (tx) => {
      await tx.update(providerCredentials).set({ status, updatedAt: sql`now()` }).where(eq(providerCredentials.id, cred.id));
      await notifyControl(tx, { type: "credential_changed", org_id: ctx.orgId, project_id: ctx.projectId });
      await writeAudit(tx, {
        orgId: ctx.orgId,
        userId: ctx.userId,
        actor: ctx.actor,
        action: status === "active" ? "credential.enabled" : "credential.disabled",
        targetType: "provider_credential",
        targetId: cred.id,
        details: { provider: cred.provider, slug: cred.slug, last4: cred.last4 },
      });
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new UserError("duplicate", clashMessage(cred.provider, cred.slug, cred.environment));
    throw e;
  }
}

export async function deleteCredential(db: Db, ctx: CredentialContext, credentialId: string) {
  const cred = await loadCredential(db, ctx.projectId, credentialId);
  await db.transaction(async (tx) => {
    await tx.delete(providerCredentials).where(eq(providerCredentials.id, cred.id));
    await notifyControl(tx, { type: "credential_changed", org_id: ctx.orgId, project_id: ctx.projectId });
    await writeAudit(tx, {
      orgId: ctx.orgId,
      userId: ctx.userId,
      actor: ctx.actor,
      action: "credential.deleted",
      targetType: "provider_credential",
      targetId: cred.id,
      details: { provider: cred.provider, slug: cred.slug, last4: cred.last4 },
    });
  });
}

export interface CredentialRow {
  id: string;
  provider: ProviderId;
  slug: string;
  displayName: string;
  environment: EnvironmentName | null;
  last4: string;
  status: "active" | "disabled";
  lastVerifiedAt: string | null;
  addedBy: string | null;
  createdAt: string;
}

/** The Providers table (2.5.4). Never selects ciphertext. */
export async function listCredentials(db: Db, projectId: string): Promise<CredentialRow[]> {
  const rows = await db
    .select({
      id: providerCredentials.id,
      provider: providerCredentials.provider,
      slug: providerCredentials.slug,
      environment: environments.name,
      last4: providerCredentials.last4,
      status: providerCredentials.status,
      lastVerifiedAt: providerCredentials.lastVerifiedAt,
      addedBy: users.email,
      createdAt: providerCredentials.createdAt,
    })
    .from(providerCredentials)
    .leftJoin(environments, eq(environments.id, providerCredentials.environmentId))
    .leftJoin(users, eq(users.id, providerCredentials.createdBy))
    .where(eq(providerCredentials.projectId, projectId))
    .orderBy(asc(providerCredentials.createdAt));
  const iso = (v: unknown) => (v === null || v === undefined ? null : new Date(v as string).toISOString());
  return rows.map((r) => ({
    ...r,
    displayName: providerDisplayName(r.provider, r.slug),
    lastVerifiedAt: iso(r.lastVerifiedAt),
    createdAt: iso(r.createdAt)!,
  }));
}

export { getPreset };

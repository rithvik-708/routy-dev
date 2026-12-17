"use server";

import type { EnvironmentName, MaxTokensField } from "@routy/shared";
import { isEnvironmentName } from "@routy/shared";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { AccessError, type Role, requireAccess } from "@/server/access";
import { createApiKey, revokeApiKey } from "@/server/api-keys-service";
import { addCredential, deleteCredential, replaceCredential, setCredentialStatus } from "@/server/credentials-service";
import { UserError } from "@/server/errors";
import { gateway } from "@/server/gateway";
import { createProject, effectivePlan } from "@/server/projects-service";
import { deleteProject, renameProject, updateEnvironment } from "@/server/settings-service";
import type { Mode, Strategy } from "@/lib/routing";

/**
 * Dashboard mutations (2.6: server actions, with Next's own origin check). Every action runs
 * requireAccess first. Messages for the user come from UserError; anything else is logged and
 * shown as a generic error. No action ever logs a key.
 */
export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; unreachable?: boolean };

const GENERIC = "Something went wrong. Try again.";

async function run<T extends object>(label: string, fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    if (e instanceof AccessError) return { ok: false, error: e.status === 401 ? "Your session ended. Sign in again." : "You don't have access to do this." };
    console.error(`${label} failed:`, e instanceof Error ? e.message : e);
    return { ok: false, error: GENERIC };
  }
}

async function projectAccess(projectId: string, role: Role) {
  const a = await requireAccess({ projectId, role });
  return { access: a, ctx: { orgId: a.org.id, projectId: a.project!.id, userId: a.user.id, actor: "user" as const } };
}

const str = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
};

// ---- projects

export async function createProjectAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  let slug = "";
  const result = await run("create project", async () => {
    const a = await requireAccess({ role: "admin" });
    const p = await createProject(getDb(), {
      orgId: a.org.id,
      userId: a.user.id,
      name: str(form, "name"),
      slug: str(form, "slug") || undefined,
    });
    slug = p.slug;
    return { ok: true };
  });
  if (!result.ok) return result;
  revalidatePath("/projects");
  redirect(`/onboarding?project=${encodeURIComponent(slug)}&step=2`);
}

// ---- provider credentials (admin)

export interface ProviderInput {
  projectId: string;
  provider: string;
  slug?: string;
  baseUrl?: string;
  maxTokensField?: MaxTokensField;
  apiKey: string;
  scope: string; // "all" or an environment name
  force?: boolean;
}

export async function addProviderAction(input: ProviderInput): Promise<ActionResult<{ verified: boolean }>> {
  return run<{ verified: boolean }>("add provider", async () => {
    const { access, ctx } = await projectAccess(input.projectId, "admin");
    const environment: EnvironmentName | null = input.scope === "all" ? null : isEnvironmentName(input.scope) ? input.scope : null;
    if (input.scope !== "all" && environment === null) throw new UserError("invalid_scope", "Choose a scope.");
    const r = await addCredential(getDb(), ctx, {
      provider: input.provider,
      slug: input.slug,
      baseUrl: input.baseUrl,
      maxTokensField: input.maxTokensField,
      apiKey: input.apiKey,
      environment,
      force: input.force,
    });
    if (!r.ok) return { ok: false, error: r.message, unreachable: true };
    revalidatePath(`/p/${access.project!.slug}/providers`);
    return { ok: true, verified: r.verified };
  });
}

export async function replaceProviderAction(input: {
  projectId: string;
  credentialId: string;
  apiKey: string;
  force?: boolean;
}): Promise<ActionResult<{ verified: boolean }>> {
  return run<{ verified: boolean }>("replace provider key", async () => {
    const { access, ctx } = await projectAccess(input.projectId, "admin");
    const r = await replaceCredential(getDb(), ctx, input);
    if (!r.ok) return { ok: false, error: r.message, unreachable: true };
    revalidatePath(`/p/${access.project!.slug}/providers`);
    return { ok: true, verified: r.verified };
  });
}

export async function setProviderStatusAction(input: { projectId: string; credentialId: string; status: "active" | "disabled" }): Promise<ActionResult> {
  return run("set provider status", async () => {
    const { access, ctx } = await projectAccess(input.projectId, "admin");
    await setCredentialStatus(getDb(), ctx, input.credentialId, input.status);
    revalidatePath(`/p/${access.project!.slug}/providers`);
    return { ok: true };
  });
}

export async function deleteProviderAction(input: { projectId: string; credentialId: string }): Promise<ActionResult> {
  return run("delete provider", async () => {
    const { access, ctx } = await projectAccess(input.projectId, "admin");
    await deleteCredential(getDb(), ctx, input.credentialId);
    revalidatePath(`/p/${access.project!.slug}/providers`);
    return { ok: true };
  });
}

// ---- Routy keys

export interface CreatedKeyView {
  id: string;
  key: string;
  environment: EnvironmentName;
  name: string;
}

/** Returns the plaintext key exactly once, to the browser that asked. */
export async function createKeyAction(input: { projectId: string; environment: string; name?: string }): Promise<ActionResult<{ created: CreatedKeyView }>> {
  return run("create key", async () => {
    if (!isEnvironmentName(input.environment)) throw new UserError("invalid_environment", "Choose an environment.");
    const { access, ctx } = await projectAccess(input.projectId, "member");
    const k = await createApiKey(getDb(), ctx, { environment: input.environment, name: input.name });
    revalidatePath(`/p/${access.project!.slug}/keys`);
    return { ok: true, created: { id: k.id, key: k.key, environment: k.environment, name: k.name } };
  });
}

export async function revokeKeyAction(input: { projectId: string; keyId: string }): Promise<ActionResult> {
  return run("revoke key", async () => {
    const { access, ctx } = await projectAccess(input.projectId, "member");
    await revokeApiKey(getDb(), ctx, input.keyId);
    revalidatePath(`/p/${access.project!.slug}/keys`);
    return { ok: true };
  });
}

// ---- routing (admin)

export async function updateEnvironmentAction(input: {
  projectId: string;
  environmentId: string;
  mode: Mode;
  strategy: Strategy;
  dailySpendCapUsd: number | null;
}): Promise<ActionResult<{ changed: boolean }>> {
  return run<{ changed: boolean }>("update environment", async () => {
    const { access, ctx } = await projectAccess(input.projectId, "admin");
    const db = getDb();
    const [plan, caps] = await Promise.all([effectivePlan(db, ctx.orgId), gateway().capabilities()]);
    const r = await updateEnvironment(db, ctx, input, { plan, gatewayModes: caps.ok ? caps.data.modes : null });
    revalidatePath(`/p/${access.project!.slug}/routing`);
    return { ok: true, changed: r.changed };
  });
}

// ---- project settings

export async function renameProjectAction(input: { projectId: string; name: string }): Promise<ActionResult> {
  return run("rename project", async () => {
    const { access, ctx } = await projectAccess(input.projectId, "admin");
    await renameProject(getDb(), ctx, input.name);
    revalidatePath(`/p/${access.project!.slug}`, "layout");
    revalidatePath("/projects");
    return { ok: true };
  });
}

/** Owner only (2.5.8). Redirects to /projects on success. */
export async function deleteProjectAction(input: { projectId: string; confirmSlug: string }): Promise<ActionResult> {
  const result = await run("delete project", async () => {
    const { ctx } = await projectAccess(input.projectId, "owner");
    await deleteProject(getDb(), ctx, input.confirmSlug, (id) => gateway().deleteProjectData(id));
    return { ok: true };
  });
  if (!result.ok) return result;
  revalidatePath("/projects");
  redirect("/projects");
}

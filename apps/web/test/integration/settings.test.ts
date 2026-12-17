/**
 * DB-4 services against a real database: routing settings, rename and delete (C13, C14).
 * Needs TEST_DASHBOARD_DATABASE_URL (bootstrapped + migrated).
 */
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { ensureAccount } from "@/server/account";
import { createApiKey } from "@/server/api-keys-service";
import { addCredential } from "@/server/credentials-service";
import { createProject } from "@/server/projects-service";
import { deleteProject, listEnvironmentSettings, renameProject, updateEnvironment } from "@/server/settings-service";

const URL_ = process.env.TEST_DASHBOARD_DATABASE_URL;
const WITH_AUTO = ["shadow", "passthrough", "auto"];
const NO_AUTO = ["shadow", "passthrough"];

describe.skipIf(!URL_)("DB-4 services (database)", () => {
  let client: postgres.Sql;
  let listener: postgres.Sql;
  let db: Db;
  const notices: Record<string, unknown>[] = [];
  const orgIds: string[] = [];
  const userIds: string[] = [];

  async function newProject(label: string) {
    const userId = randomUUID();
    userIds.push(userId);
    const { orgId } = await ensureAccount(db, { id: userId, email: `${label}-${userId.slice(0, 8)}@test.routy.dev`, name: null });
    orgIds.push(orgId);
    const p = await createProject(db, { orgId, userId, name: label });
    const envs = await listEnvironmentSettings(db, p.id);
    const env = (name: string) => envs.find((e) => e.name === name)!;
    return { ctx: { orgId, userId, projectId: p.id, actor: "user" as const }, slug: p.slug, env };
  }

  async function noticesFor(projectId: string, type: string, n = 1) {
    for (let i = 0; i < 50; i++) {
      const got = notices.filter((m) => m.project_id === projectId && m.type === type);
      if (got.length >= n) return got;
      await new Promise((r) => setTimeout(r, 20));
    }
    return notices.filter((m) => m.project_id === projectId && m.type === type);
  }

  const audit = (targetId: string) =>
    client<{ action: string; details: Record<string, unknown> }[]>`select action, details from control.audit_log where target_id = ${targetId} order by id`;

  beforeAll(async () => {
    process.env.ROUTY_CREDENTIALS_KEY_CURRENT = "1";
    process.env.ROUTY_CREDENTIALS_KEY_V1 = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
    client = postgres(URL_!, { max: 4, onnotice: () => {} });
    listener = postgres(URL_!, { max: 1, onnotice: () => {} });
    db = drizzle(client, { schema });
    await listener.listen("routy_control", (payload) => notices.push(JSON.parse(payload)));
  });

  afterAll(async () => {
    if (orgIds.length) await db.delete(schema.orgs).where(inArray(schema.orgs.id, orgIds));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await listener?.end();
    await client?.end();
  });

  describe("routing settings", () => {
    it("updates the row, notifies environment_updated and audits each changed field", async () => {
      const { ctx, env } = await newProject("route");
      const staging = env("staging");
      const r = await updateEnvironment(
        db,
        ctx,
        { environmentId: staging.id, mode: "auto", strategy: "cheapest", dailySpendCapUsd: 12.5 },
        { plan: "pro", gatewayModes: WITH_AUTO },
      );
      expect(r.changed).toBe(true);
      const [row] = await client`select mode, strategy, daily_spend_cap_usd, updated_at > created_at as touched from control.environments where id = ${staging.id}`;
      expect(row).toEqual({ mode: "auto", strategy: "cheapest", daily_spend_cap_usd: "12.50", touched: true });
      expect(await noticesFor(ctx.projectId, "environment_updated")).toEqual([
        { v: 1, type: "environment_updated", org_id: ctx.orgId, project_id: ctx.projectId },
      ]);
      expect(await audit(staging.id)).toEqual([
        { action: "environment.mode_changed", details: { environment: "staging", from: "shadow", to: "auto" } },
        { action: "environment.strategy_changed", details: { environment: "staging", from: "balanced", to: "cheapest" } },
        { action: "environment.spend_cap_changed", details: { environment: "staging", from: null, to: 12.5 } },
      ]);

      // Saving the same values changes nothing and sends nothing.
      const again = await updateEnvironment(
        db,
        ctx,
        { environmentId: staging.id, mode: "auto", strategy: "cheapest", dailySpendCapUsd: 12.5 },
        { plan: "pro", gatewayModes: WITH_AUTO },
      );
      expect(again.changed).toBe(false);
      expect(await audit(staging.id)).toHaveLength(3);
    });

    it("refuses Routing on Free and without the auto capability, but keeps an existing auto (C8)", async () => {
      const { ctx, env } = await newProject("rules");
      const prod = env("production");
      const input = { environmentId: prod.id, mode: "auto" as const, strategy: "balanced" as const, dailySpendCapUsd: null };
      await expect(updateEnvironment(db, ctx, input, { plan: "free", gatewayModes: WITH_AUTO })).rejects.toMatchObject({ code: "routing_unavailable" });
      await expect(updateEnvironment(db, ctx, input, { plan: "pro", gatewayModes: NO_AUTO })).rejects.toMatchObject({ code: "routing_unavailable" });
      await expect(updateEnvironment(db, ctx, input, { plan: "pro", gatewayModes: null })).rejects.toMatchObject({ code: "routing_unavailable" });

      await updateEnvironment(db, ctx, input, { plan: "pro", gatewayModes: WITH_AUTO });
      // The trial ended: the org is Free, the environment stays on auto, and a cap change still saves.
      const r = await updateEnvironment(db, ctx, { ...input, dailySpendCapUsd: 5 }, { plan: "free", gatewayModes: NO_AUTO });
      expect(r.changed).toBe(true);
      const [row] = await client`select mode, daily_spend_cap_usd from control.environments where id = ${prod.id}`;
      expect(row).toEqual({ mode: "auto", daily_spend_cap_usd: "5.00" });
    });

    it("rejects bad caps and another project's environment", async () => {
      const a = await newProject("capa");
      const b = await newProject("capb");
      const rules = { plan: "pro" as const, gatewayModes: WITH_AUTO };
      const base = { environmentId: a.env("staging").id, mode: "shadow" as const, strategy: "balanced" as const };
      await expect(updateEnvironment(db, a.ctx, { ...base, dailySpendCapUsd: 0 }, rules)).rejects.toMatchObject({ code: "invalid_cap" });
      await expect(updateEnvironment(db, a.ctx, { ...base, dailySpendCapUsd: -3 }, rules)).rejects.toMatchObject({ code: "invalid_cap" });
      await expect(updateEnvironment(db, b.ctx, { ...base, dailySpendCapUsd: null }, rules)).rejects.toMatchObject({ code: "not_found" });
    });
  });

  describe("project settings", () => {
    it("renames with a project_updated notice and an audit row", async () => {
      const { ctx, slug } = await newProject("rename");
      expect((await renameProject(db, ctx, "  New Name ")).changed).toBe(true);
      const [p] = await client`select name, slug from control.projects where id = ${ctx.projectId}`;
      expect(p).toEqual({ name: "New Name", slug });
      expect(await noticesFor(ctx.projectId, "project_updated", 2)).toHaveLength(2); // create + rename
      expect((await audit(ctx.projectId)).at(-1)).toEqual({ action: "project.renamed", details: { from: "rename", to: "New Name" } });
      expect((await renameProject(db, ctx, "New Name")).changed).toBe(false);
      await expect(renameProject(db, ctx, "   ")).rejects.toMatchObject({ code: "invalid_name" });
      await expect(renameProject(db, ctx, "x".repeat(61))).rejects.toMatchObject({ code: "invalid_name" });
    });

    it("deletes per C14: deleted_at, keys revoked, credentials disabled, notice, audit, then C12 #7", async () => {
      const { ctx, slug } = await newProject("delete");
      await createApiKey(db, ctx, { environment: "production" });
      await createApiKey(db, ctx, { environment: "development" });
      await addCredential(db, ctx, { provider: "nvidia-nim", apiKey: "nvapi-test-1234", environment: null });
      const deleteData = vi.fn(async () => ({ ok: true as const, data: { accepted: true } }));

      await expect(deleteProject(db, ctx, "wrong", deleteData)).rejects.toMatchObject({ code: "confirm" });
      expect(deleteData).not.toHaveBeenCalled();

      expect(await deleteProject(db, ctx, slug, deleteData)).toEqual({ keysRevoked: 2, credentialsDisabled: 1 });
      expect(deleteData).toHaveBeenCalledWith(ctx.projectId);
      const [p] = await client`select deleted_at is not null as deleted from control.projects where id = ${ctx.projectId}`;
      expect(p!.deleted).toBe(true);
      const [k] = await client`select count(*)::int as live from control.api_keys where project_id = ${ctx.projectId} and revoked_at is null`;
      expect(k!.live).toBe(0);
      const [c] = await client`select status from control.provider_credentials where project_id = ${ctx.projectId}`;
      expect(c!.status).toBe("disabled");
      expect(await noticesFor(ctx.projectId, "project_deleted")).toEqual([
        { v: 1, type: "project_deleted", org_id: ctx.orgId, project_id: ctx.projectId },
      ]);
      expect((await audit(ctx.projectId)).at(-1)).toEqual({
        action: "project.deleted",
        details: { name: "delete", slug, keys_revoked: 2, credentials_disabled: 1 },
      });

      // The slug is free again, and a second delete is a not-found.
      await expect(deleteProject(db, ctx, slug, deleteData)).rejects.toMatchObject({ code: "not_found" });
      const again = await createProject(db, { orgId: ctx.orgId, userId: ctx.userId, name: "delete" });
      expect(again.slug).toBe(slug);
    });

    it("logs, never throws, when the gateway call fails", async () => {
      const { ctx, slug } = await newProject("gwfail");
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      await deleteProject(db, ctx, slug, async () => ({ ok: false as const, reason: "unavailable" as const }));
      await deleteProject(db, (await newProject("gwthrow")).ctx, "gwthrow", async () => {
        throw new Error("boom");
      });
      expect(errors).toHaveBeenCalledTimes(2);
      expect(String(errors.mock.calls[0]![0])).toContain("unavailable");
      errors.mockRestore();
      const [p] = await client`select deleted_at is not null as deleted from control.projects where id = ${ctx.projectId}`;
      expect(p!.deleted).toBe(true);
    });
  });

  it("leaves the trial check to org_effective_plan", async () => {
    // Sanity: a project whose org's trial ended reads as Free through the view used by the actions.
    const { ctx } = await newProject("plan");
    await db.update(schema.orgs).set({ trialEndsAt: sql`now() - interval '1 day'` }).where(eq(schema.orgs.id, ctx.orgId));
    const [row] = await client`select effective_plan from control.org_effective_plan where org_id = ${ctx.orgId}`;
    expect(row!.effective_plan).toBe("free");
  });
});

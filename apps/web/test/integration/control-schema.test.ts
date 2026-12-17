/**
 * Integration: the control schema as both roles see it (contract C4.1–C4.3).
 * Needs a database bootstrapped with supabase/bootstrap.sql and migrated:
 *   TEST_DASHBOARD_DATABASE_URL (role routy_dashboard), TEST_GATEWAY_DATABASE_URL (role routy_gateway).
 * Skipped when they aren't set.
 */
import { randomUUID } from "node:crypto";
import { decryptCredential, displayPrefix, sha256Hex } from "@routy/shared";
import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkControlSchema } from "@/db/checks";

const DASH_URL = process.env.TEST_DASHBOARD_DATABASE_URL;
const GW_URL = process.env.TEST_GATEWAY_DATABASE_URL;

// C5 / C6 vectors
const KEY = "rty_dev_Ab3xQ9mZ7kLp2RtV8nWc4YhJ6sDf1GuE";
const MASTER_B64 = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
const CRED = {
  id: "11111111-2222-4333-8444-555555555555",
  projectId: "66666666-7777-4888-9999-aaaaaaaaaaaa",
  iv: Buffer.from("a0a1a2a3a4a5a6a7a8a9aaab", "hex"),
  ciphertext: Buffer.from("9573515920b87692100af2a77e57b6bb13d83662bf87725cad", "hex"),
  authTag: Buffer.from("5c41244d68e1eb55d0319ed1b1ca3b78", "hex"),
};

/** C4.3, exactly as the gateway runs it. */
const keyLookup = (sql: Sql, hash: string) => sql`
select k.id            as key_id,
       k.project_id,
       k.environment_id,
       e.name          as environment,
       e.mode,
       e.strategy,
       e.daily_spend_cap_usd,
       e.updated_at    as environment_updated_at,
       p.org_id,
       p.slug          as project_slug,
       p.daily_request_limit,
       ep.effective_plan
from control.api_keys k
join control.environments e      on e.id = k.environment_id
join control.projects p          on p.id = k.project_id
join control.org_effective_plan ep on ep.org_id = p.org_id
where k.key_hash = ${hash}
  and k.revoked_at is null
  and p.deleted_at is null`;

describe.skipIf(!DASH_URL || !GW_URL)("control schema (both roles)", () => {
  let dash: Sql;
  let gw: Sql;
  const userId = randomUUID();
  const orgId = randomUUID();
  const envIds: Record<string, string> = {};

  beforeAll(async () => {
    dash = postgres(DASH_URL!, { max: 1, onnotice: () => {} });
    gw = postgres(GW_URL!, { max: 1, onnotice: () => {} });
    // Leftovers from an earlier failed run (fixed vector ids).
    await dash`delete from control.projects where id = ${CRED.projectId}`;
    await dash`delete from control.api_keys where key_hash = ${sha256Hex(KEY)}`;

    await dash.begin(async (tx) => {
      await tx`insert into control.users (id, email) values (${userId}, ${`it-${userId}@example.com`})`;
      await tx`insert into control.orgs (id, name, trial_ends_at) values (${orgId}, 'IT org', now() + interval '14 days')`;
      await tx`insert into control.org_members (org_id, user_id, role) values (${orgId}, ${userId}, 'owner')`;
      await tx`insert into control.projects (id, org_id, name, slug) values (${CRED.projectId}, ${orgId}, 'demo', 'demo')`;
      for (const name of ["production", "staging", "development"]) {
        const [row] = await tx<{ id: string }[]>`
          insert into control.environments (project_id, name) values (${CRED.projectId}, ${name}) returning id`;
        envIds[name] = row!.id;
      }
      await tx`
        insert into control.api_keys (project_id, environment_id, name, display_prefix, key_hash, created_by, created_via)
        values (${CRED.projectId}, ${envIds.development!}, 'dev key', ${displayPrefix(KEY)}, ${sha256Hex(KEY)}, ${userId}, 'dashboard')`;
      await tx`
        insert into control.provider_credentials (id, project_id, provider, slug, ciphertext, iv, auth_tag, key_version, last4)
        values (${CRED.id}, ${CRED.projectId}, 'openai', 'openai', ${CRED.ciphertext}, ${CRED.iv}, ${CRED.authTag}, 1, '0001')`;
      await tx`
        insert into control.audit_log (org_id, user_id, actor, action) values (${orgId}, ${userId}, 'system', 'org.created')`;
    });
  });

  afterAll(async () => {
    if (dash) {
      await dash`delete from control.orgs where id = ${orgId}`;
      await dash`delete from control.users where id = ${userId}`;
      await dash.end();
    }
    await gw?.end();
  });

  it("passes the RLS/policy/view check", async () => {
    expect(await checkControlSchema(dash)).toEqual([]);
  });

  it("routy_dashboard owns every control table", async () => {
    const owners = await dash<{ owner: string }[]>`
      select distinct pg_get_userbyid(c.relowner) as owner
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'control' and c.relkind in ('r', 'v')`;
    expect(owners.map((o) => o.owner)).toEqual(["routy_dashboard"]);
  });

  it("the gateway's C4.3 key lookup finds the key, with the trial's effective plan", async () => {
    const rows = await keyLookup(gw, sha256Hex(KEY));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      project_id: CRED.projectId,
      environment_id: envIds.development,
      environment: "development",
      mode: "shadow",
      strategy: "balanced",
      daily_spend_cap_usd: null,
      org_id: orgId,
      project_slug: "demo",
      daily_request_limit: null,
      effective_plan: "pro",
    });
  });

  it("the gateway reads and decrypts the C4.3 credentials", async () => {
    const rows = await gw<{ id: string; ciphertext: Buffer; iv: Buffer; auth_tag: Buffer }[]>`
      select * from control.provider_credentials
      where project_id = ${CRED.projectId} and status = 'active'
        and (environment_id is null or environment_id = ${envIds.development!})`;
    expect(rows).toHaveLength(1);
    const r = rows[0]!;
    expect(
      decryptCredential({
        ciphertext: r.ciphertext,
        iv: r.iv,
        authTag: r.auth_tag,
        credentialId: r.id,
        projectId: CRED.projectId,
        keyB64: MASTER_B64,
      }),
    ).toBe("sk-test-routy-vector-0001");
  });

  it("the gateway sees no rows in tables without a gateway_read policy", async () => {
    for (const table of ["users", "org_members", "audit_log"]) {
      const [row] = await gw<{ n: number }[]>`select count(*)::int as n from ${gw("control")}.${gw(table)}`;
      expect(row?.n, table).toBe(0);
    }
    const [mine] = await dash<{ n: number }[]>`select count(*)::int as n from control.audit_log where org_id = ${orgId}`;
    expect(mine?.n).toBe(1);
  });

  it("the gateway can't write the control schema", async () => {
    await expect(gw`update control.projects set name = 'x' where id = ${CRED.projectId}`).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      gw`insert into control.orgs (name) values ('nope')`,
    ).rejects.toThrow(/permission denied/);
  });

  it("revoked keys and deleted projects disappear from the lookup", async () => {
    await dash`update control.api_keys set revoked_at = now() where key_hash = ${sha256Hex(KEY)}`;
    expect(await keyLookup(gw, sha256Hex(KEY))).toHaveLength(0);
    await dash`update control.api_keys set revoked_at = null where key_hash = ${sha256Hex(KEY)}`;
    await dash`update control.projects set deleted_at = now() where id = ${CRED.projectId}`;
    expect(await keyLookup(gw, sha256Hex(KEY))).toHaveLength(0);
    await dash`update control.projects set deleted_at = null where id = ${CRED.projectId}`;
  });

  it.each([
    ["free", "now() - interval '1 day'", null, "free"],
    ["free", null, "now() + interval '1 day'", "pro"],
    ["pro", null, null, "pro"],
    ["enterprise", null, null, "enterprise"],
    ["free", "now() + interval '1 hour'", null, "pro"],
  ])("org_effective_plan: plan=%s trial=%s grace=%s → %s", async (plan, trial, grace, expected) => {
    await dash.unsafe(
      `update control.orgs set plan = $1, trial_ends_at = ${trial ?? "null"}, plan_grace_until = ${grace ?? "null"} where id = $2`,
      [plan, orgId],
    );
    const [row] = await gw<{ effective_plan: string }[]>`
      select effective_plan from control.org_effective_plan where org_id = ${orgId}`;
    expect(row?.effective_plan).toBe(expected);
  });

  it("enforces the C4.2 checks", async () => {
    await expect(
      dash`insert into control.projects (org_id, name, slug) values (${orgId}, 'x', 'Bad Slug')`,
    ).rejects.toThrow(/projects_slug_check/);
    await expect(
      dash`insert into control.projects (org_id, name, slug) values (${orgId}, 'again', 'demo')`,
    ).rejects.toThrow(/projects_org_slug_uq/);
    await expect(
      dash`insert into control.provider_credentials (id, project_id, provider, slug, ciphertext, iv, auth_tag, key_version, last4)
           values (${randomUUID()}, ${CRED.projectId}, 'custom', 'fake', '\\x00', ${CRED.iv}, ${CRED.authTag}, 1, 'abcd')`,
    ).rejects.toThrow(/provider_credentials_check/);
  });
});

/**
 * DB-6: device login (2.12.2) and CLI tokens against a real database: happy path, denied,
 * expired, slow_down, token expiry and revocation. Needs TEST_DASHBOARD_DATABASE_URL.
 */
import { randomUUID } from "node:crypto";
import { CLI_TOKEN_RE, DEVICE_CODE_RE, USER_CODE_RE, sha256Hex } from "@routy/shared";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { ensureAccount } from "@/server/account";
import {
  authenticateCliToken,
  cleanClientName,
  decideDevice,
  deviceInfo,
  listCliSessions,
  normaliseUserCode,
  pollDevice,
  revokeCliToken,
  startDevice,
} from "@/server/cli-auth";

const URL_ = process.env.TEST_DASHBOARD_DATABASE_URL;
const APP = "https://app.example";

describe.skipIf(!URL_)("DB-6 device login and CLI tokens (database)", () => {
  let client: postgres.Sql;
  let db: Db;
  const orgIds: string[] = [];
  const userIds: string[] = [];

  async function person(label: string) {
    const id = randomUUID();
    userIds.push(id);
    const email = `${label}-${id.slice(0, 8)}@test.routy.dev`;
    const { orgId } = await ensureAccount(db, { id, email, name: null });
    orgIds.push(orgId);
    return { userId: id, orgId, email };
  }
  /** Lets the next poll count as "after the interval". */
  const backdatePoll = (code: string) =>
    client`update control.device_codes set last_polled_at = now() - interval '10 seconds' where device_code_hash = ${sha256Hex(code)}`;

  beforeAll(() => {
    client = postgres(URL_!, { max: 2, onnotice: () => {} });
    db = drizzle(client, { schema });
  });
  afterAll(async () => {
    await client`delete from control.device_codes where client_name like 'test-%'`;
    if (orgIds.length) await db.delete(schema.orgs).where(inArray(schema.orgs.id, orgIds));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await client?.end();
  });

  it("happy path: start → pending → approve → token (hash only, 90 days), consumed, audited", async () => {
    const me = await person("device");
    const s = await startDevice(db, { clientName: "test-laptop", ip: "203.0.113.7", appOrigin: APP });
    expect(s.device_code).toMatch(DEVICE_CODE_RE);
    expect(s.user_code).toMatch(USER_CODE_RE);
    expect(s).toMatchObject({ verification_uri: `${APP}/device`, verification_uri_complete: `${APP}/device?code=${s.user_code}`, expires_in: 600, interval: 5 });
    const [row] = await client`select device_code_hash, host(requester_ip) as ip, status from control.device_codes where user_code = ${s.user_code}`;
    expect(row).toEqual({ device_code_hash: sha256Hex(s.device_code), ip: "203.0.113.7", status: "pending" });

    expect(await pollDevice(db, s.device_code)).toEqual({ ok: false, error: "authorization_pending" });
    expect(await pollDevice(db, s.device_code)).toEqual({ ok: false, error: "slow_down" });

    const info = await deviceInfo(db, s.user_code.toLowerCase().replace("-", ""));
    expect(info).toMatchObject({ userCode: s.user_code, clientName: "test-laptop", requesterIp: "203.0.113.7", status: "pending", expired: false });
    await decideDevice(db, { userCode: s.user_code, userId: me.userId, orgId: me.orgId, approve: true });
    await expect(decideDevice(db, { userCode: s.user_code, userId: me.userId, orgId: me.orgId, approve: true })).rejects.toMatchObject({ code: "expired" });

    await backdatePoll(s.device_code);
    const t = await pollDevice(db, s.device_code);
    if (!t.ok) throw new Error(t.error);
    expect(t.access_token).toMatch(CLI_TOKEN_RE);
    expect(t).toMatchObject({ token_type: "bearer", expires_in: 90 * 86_400, user: { email: me.email } });
    const [tok] = await client`select token_hash, client_name, round(extract(epoch from expires_at - created_at) / 86400) as days from control.cli_tokens where user_id = ${me.userId}`;
    expect(tok).toEqual({ token_hash: sha256Hex(t.access_token), client_name: "test-laptop", days: "90" });
    // Consumed: the code can't be used again.
    expect(await pollDevice(db, s.device_code)).toEqual({ ok: false, error: "expired_token" });
    const audit = await client`select action from control.audit_log where user_id = ${me.userId} and action like 'device.%' or (user_id = ${me.userId} and action like 'cli_token.%') order by id`;
    expect(audit.map((a) => a.action)).toEqual(["device.approved", "cli_token.created"]);

    // The token authenticates and records last use.
    const p = await authenticateCliToken(db, `Bearer ${t.access_token}`);
    expect(p?.userId).toBe(me.userId);
    const [used] = await client`select last_used_at is not null as used from control.cli_tokens where user_id = ${me.userId}`;
    expect(used!.used).toBe(true);
    expect(await listCliSessions(db, me.userId)).toHaveLength(1);
  });

  it("denied → access_denied; audited", async () => {
    const me = await person("deny");
    const s = await startDevice(db, { clientName: "test-deny", ip: null, appOrigin: APP });
    await decideDevice(db, { userCode: s.user_code, userId: me.userId, orgId: me.orgId, approve: false });
    expect(await pollDevice(db, s.device_code)).toEqual({ ok: false, error: "access_denied" });
    const [a] = await client`select action from control.audit_log where user_id = ${me.userId} and action = 'device.denied'`;
    expect(a).toBeTruthy();
  });

  it("expired → expired_token, and it can't be approved", async () => {
    const me = await person("expire");
    const s = await startDevice(db, { clientName: "test-expire", ip: null, appOrigin: APP });
    await client`update control.device_codes set expires_at = now() - interval '1 second' where user_code = ${s.user_code}`;
    expect(await pollDevice(db, s.device_code)).toEqual({ ok: false, error: "expired_token" });
    await expect(decideDevice(db, { userCode: s.user_code, userId: me.userId, orgId: me.orgId, approve: true })).rejects.toMatchObject({ code: "expired" });
    expect(await pollDevice(db, "not-a-device-code")).toEqual({ ok: false, error: "expired_token" });
    expect(await pollDevice(db, "A".repeat(40))).toEqual({ ok: false, error: "expired_token" });
  });

  it("rejects expired, revoked and malformed tokens; revocation is audited", async () => {
    const me = await person("token");
    const s = await startDevice(db, { clientName: "test-token", ip: null, appOrigin: APP });
    await decideDevice(db, { userCode: s.user_code, userId: me.userId, orgId: me.orgId, approve: true });
    const t = await pollDevice(db, s.device_code);
    if (!t.ok) throw new Error(t.error);
    const p = await authenticateCliToken(db, `Bearer ${t.access_token}`);
    expect(p).not.toBeNull();

    for (const bad of [null, "", t.access_token, `Bearer ${t.access_token}x`, `Basic ${t.access_token}`]) {
      expect(await authenticateCliToken(db, bad)).toBeNull();
    }
    await db.update(schema.cliTokens).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(schema.cliTokens.id, p!.tokenId));
    expect(await authenticateCliToken(db, `Bearer ${t.access_token}`)).toBeNull();
    expect(await listCliSessions(db, me.userId)).toHaveLength(0);

    await db.update(schema.cliTokens).set({ expiresAt: sql`now() + interval '1 day'` }).where(eq(schema.cliTokens.id, p!.tokenId));
    const other = await person("other");
    await expect(revokeCliToken(db, { userId: other.userId, orgId: other.orgId, tokenId: p!.tokenId, actor: "user" })).rejects.toMatchObject({ code: "not_found" });
    await revokeCliToken(db, { userId: me.userId, orgId: me.orgId, tokenId: p!.tokenId, actor: "user" });
    expect(await authenticateCliToken(db, `Bearer ${t.access_token}`)).toBeNull();
    const [a] = await client`select actor, details from control.audit_log where target_id = ${p!.tokenId} and action = 'cli_token.revoked'`;
    expect(a).toEqual({ actor: "user", details: { client_name: "test-token" } });
  });

  it("normalises user codes and client names", () => {
    expect(normaliseUserCode("bcdf ghjk")).toBe("BCDF-GHJK");
    expect(normaliseUserCode("BCDF-GHJ")).toBeNull();
    expect(normaliseUserCode("AEIO-UAEI")).toBeNull();
    expect(cleanClientName("  my\u0007laptop ")).toBe("mylaptop");
    expect(cleanClientName("")).toBe("unknown computer");
    expect(cleanClientName("x".repeat(80))).toHaveLength(60);
  });
});

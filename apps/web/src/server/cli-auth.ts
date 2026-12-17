import {
  CLI_TOKEN_RE,
  DEVICE_CODE_RE,
  USER_CODE_RE,
  generateCliToken,
  generateDeviceCode,
  generateUserCode,
  sha256Hex,
} from "@routy/shared";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { cliTokens, deviceCodes, users } from "@/db/schema";
import type { Db } from "@/db/types";
import { writeAudit } from "./audit";
import { UserError } from "./errors";

/** Device login (2.12.2, RFC 8628 style) and CLI tokens (C5). Only hashes are stored. */
export const DEVICE_TTL_S = 600;
export const POLL_INTERVAL_S = 5;
export const CLI_TOKEN_TTL_S = 90 * 86_400;
const LAST_USED_EVERY_MS = 60_000;

export interface DeviceStart {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}

/** A clean client name for display: printable, at most 60 chars. */
export function cleanClientName(raw: unknown): string {
  const s = typeof raw === "string" ? raw.replace(/[^\x20-\x7e]/g, "").trim() : "";
  return (s || "unknown computer").slice(0, 60);
}

export async function startDevice(db: Db, input: { clientName: string; ip: string | null; appOrigin: string }): Promise<DeviceStart> {
  const deviceCode = generateDeviceCode();
  // Rare user-code clashes with a live row: retry with a new one.
  for (let attempt = 0; ; attempt++) {
    const userCode = generateUserCode();
    const rows = await db
      .insert(deviceCodes)
      .values({
        deviceCodeHash: sha256Hex(deviceCode),
        userCode,
        clientName: cleanClientName(input.clientName),
        requesterIp: input.ip,
        expiresAt: sql`now() + make_interval(secs => ${DEVICE_TTL_S})`,
      })
      .onConflictDoNothing({ target: deviceCodes.userCode })
      .returning({ userCode: deviceCodes.userCode });
    if (rows.length) {
      return {
        device_code: deviceCode,
        user_code: userCode,
        verification_uri: `${input.appOrigin}/device`,
        verification_uri_complete: `${input.appOrigin}/device?code=${userCode}`,
        expires_in: DEVICE_TTL_S,
        interval: POLL_INTERVAL_S,
      };
    }
    if (attempt >= 4) throw new Error("could not allocate a user code");
  }
}

export type PollResult =
  | { ok: false; error: "authorization_pending" | "slow_down" | "access_denied" | "expired_token" }
  | { ok: true; access_token: string; token_type: "bearer"; expires_in: number; user: { email: string } };

/** POST /api/cli/device/token. On approval: the row becomes consumed and a CLI token is created. */
export async function pollDevice(db: Db, deviceCode: unknown): Promise<PollResult> {
  if (typeof deviceCode !== "string" || !DEVICE_CODE_RE.test(deviceCode)) return { ok: false, error: "expired_token" };
  const hash = sha256Hex(deviceCode);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: deviceCodes.status,
        userId: deviceCodes.userId,
        clientName: deviceCodes.clientName,
        expired: sql<boolean>`${deviceCodes.expiresAt} <= now()`,
        tooSoon: sql<boolean>`${deviceCodes.lastPolledAt} is not null and ${deviceCodes.lastPolledAt} > now() - make_interval(secs => ${POLL_INTERVAL_S - 1})`,
      })
      .from(deviceCodes)
      .where(eq(deviceCodes.deviceCodeHash, hash))
      .for("update");
    if (!row || row.status === "consumed" || row.expired) return { ok: false, error: "expired_token" } as const;
    if (row.status === "denied") return { ok: false, error: "access_denied" } as const;

    if (row.status === "pending") {
      await tx.update(deviceCodes).set({ lastPolledAt: sql`now()` }).where(eq(deviceCodes.deviceCodeHash, hash));
      return { ok: false, error: row.tooSoon ? "slow_down" : "authorization_pending" } as const;
    }

    // approved
    const token = generateCliToken();
    await tx.update(deviceCodes).set({ status: "consumed", lastPolledAt: sql`now()` }).where(eq(deviceCodes.deviceCodeHash, hash));
    const [created] = await tx
      .insert(cliTokens)
      .values({
        userId: row.userId!,
        tokenHash: sha256Hex(token),
        clientName: row.clientName,
        expiresAt: sql`now() + make_interval(secs => ${CLI_TOKEN_TTL_S})`,
      })
      .returning({ id: cliTokens.id });
    const [user] = await tx.select({ email: users.email }).from(users).where(eq(users.id, row.userId!));
    await writeAudit(tx, {
      orgId: null,
      userId: row.userId,
      actor: "cli",
      action: "cli_token.created",
      targetType: "cli_token",
      targetId: created!.id,
      details: { client_name: row.clientName },
    });
    return { ok: true, access_token: token, token_type: "bearer", expires_in: CLI_TOKEN_TTL_S, user: { email: user!.email } } as const;
  });
}

export interface DeviceInfo {
  userCode: string;
  clientName: string;
  requesterIp: string | null;
  createdAt: string;
  status: "pending" | "approved" | "denied" | "consumed";
  expired: boolean;
}

export function normaliseUserCode(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[^A-Z]/g, "");
  const code = s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4)}` : "";
  return USER_CODE_RE.test(code) ? code : null;
}

/** For the /device page. */
export async function deviceInfo(db: Db, userCode: string): Promise<DeviceInfo | null> {
  const code = normaliseUserCode(userCode);
  if (!code) return null;
  const [row] = await db
    .select({
      userCode: deviceCodes.userCode,
      clientName: deviceCodes.clientName,
      requesterIp: deviceCodes.requesterIp,
      createdAt: deviceCodes.createdAt,
      status: deviceCodes.status,
      expired: sql<boolean>`${deviceCodes.expiresAt} <= now()`,
    })
    .from(deviceCodes)
    .where(eq(deviceCodes.userCode, code));
  if (!row) return null;
  return { ...row, createdAt: new Date(row.createdAt as unknown as string).toISOString() };
}

/** Approve or deny a pending, unexpired device code (2.12.2), with an audit row. */
export async function decideDevice(
  db: Db,
  input: { userCode: string; userId: string; orgId: string; approve: boolean },
): Promise<void> {
  const code = normaliseUserCode(input.userCode);
  if (!code) throw new UserError("invalid_code", "That code doesn't look right. It has 8 letters, like BCDF-GHJK.");
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(deviceCodes)
      .set(input.approve ? { status: "approved", userId: input.userId, approvedAt: sql`now()` } : { status: "denied", userId: input.userId })
      .where(and(eq(deviceCodes.userCode, code), eq(deviceCodes.status, "pending"), gt(deviceCodes.expiresAt, sql`now()`)))
      .returning({ clientName: deviceCodes.clientName, hash: deviceCodes.deviceCodeHash });
    if (!updated.length) throw new UserError("expired", "This code has expired or was already used. Run the command again for a new one.");
    await writeAudit(tx, {
      orgId: input.orgId,
      userId: input.userId,
      actor: "user",
      action: input.approve ? "device.approved" : "device.denied",
      targetType: "device_code",
      targetId: code,
      details: { client_name: updated[0]!.clientName },
    });
  });
}

export interface CliPrincipal {
  tokenId: string;
  userId: string;
}

/** `Authorization: Bearer rty_cli_…` → the token's user, if it isn't revoked or expired. */
export async function authenticateCliToken(db: Db, authorization: string | null): Promise<CliPrincipal | null> {
  const m = /^Bearer (\S+)$/.exec(authorization ?? "");
  if (!m || !CLI_TOKEN_RE.test(m[1]!)) return null;
  const [row] = await db
    .select({ id: cliTokens.id, userId: cliTokens.userId, stale: sql<boolean>`${cliTokens.lastUsedAt} is null or ${cliTokens.lastUsedAt} < now() - make_interval(secs => ${LAST_USED_EVERY_MS / 1000})` })
    .from(cliTokens)
    .where(and(eq(cliTokens.tokenHash, sha256Hex(m[1]!)), isNull(cliTokens.revokedAt), gt(cliTokens.expiresAt, sql`now()`)));
  if (!row) return null;
  if (row.stale) await db.update(cliTokens).set({ lastUsedAt: sql`now()` }).where(eq(cliTokens.id, row.id));
  return { tokenId: row.id, userId: row.userId };
}

export interface CliSession {
  id: string;
  clientName: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
}

/** The /account list: live (not revoked, not expired) tokens. */
export async function listCliSessions(db: Db, userId: string): Promise<CliSession[]> {
  const rows = await db
    .select({ id: cliTokens.id, clientName: cliTokens.clientName, createdAt: cliTokens.createdAt, lastUsedAt: cliTokens.lastUsedAt, expiresAt: cliTokens.expiresAt })
    .from(cliTokens)
    .where(and(eq(cliTokens.userId, userId), isNull(cliTokens.revokedAt), gt(cliTokens.expiresAt, sql`now()`)))
    .orderBy(desc(cliTokens.createdAt));
  const iso = (v: unknown) => (v === null ? null : new Date(v as string).toISOString());
  return rows.map((r) => ({ ...r, createdAt: iso(r.createdAt)!, lastUsedAt: iso(r.lastUsedAt), expiresAt: iso(r.expiresAt)! }));
}

/** Revoke one of the user's tokens (from /account, or `routy logout`). */
export async function revokeCliToken(db: Db, input: { userId: string; orgId: string | null; tokenId: string; actor: "user" | "cli" }): Promise<void> {
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(cliTokens)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(cliTokens.id, input.tokenId), eq(cliTokens.userId, input.userId), isNull(cliTokens.revokedAt)))
      .returning({ clientName: cliTokens.clientName });
    if (!updated.length) throw new UserError("not_found", "That CLI session doesn't exist or was already revoked.");
    await writeAudit(tx, {
      orgId: input.orgId,
      userId: input.userId,
      actor: input.actor,
      action: "cli_token.revoked",
      targetType: "cli_token",
      targetId: input.tokenId,
      details: { client_name: updated[0]!.clientName },
    });
  });
}

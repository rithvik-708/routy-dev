import { createHash, randomBytes } from "node:crypto";
import { ENV_SHORT, envFromShort, type EnvironmentName } from "./environments";

/** Key and token formats, contract C5. */

export const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
export const USER_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";
export const INVITE_CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export const API_KEY_RE = /^rty_(prod|stg|dev)_[0-9A-Za-z]{32}$/;
export const CLI_TOKEN_RE = /^rty_cli_[0-9A-Za-z]{40}$/;
export const DEVICE_CODE_RE = /^[0-9A-Za-z]{40}$/;
export const USER_CODE_RE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;
export const INVITE_CODE_RE = /^[A-Z0-9]{10}$/;
export const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

/**
 * Uniformly random string over `alphabet`, from `crypto.randomBytes` with rejection
 * sampling: bytes at or above the largest multiple of the alphabet size are discarded
 * (for base62 that is every byte >= 248), so every character is equally likely.
 */
export function randomString(alphabet: string, length: number): string {
  const n = alphabet.length;
  if (n < 2 || n > 256) throw new Error("alphabet must have 2 to 256 characters");
  const limit = 256 - (256 % n);
  let out = "";
  while (out.length < length) {
    for (const byte of randomBytes(Math.max(16, (length - out.length) * 2))) {
      if (byte >= limit) continue;
      out += alphabet[byte % n];
      if (out.length === length) break;
    }
  }
  return out;
}

/** Lowercase hex SHA-256 of the UTF-8 string. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function generateApiKey(env: EnvironmentName): string {
  return `rty_${ENV_SHORT[env]}_${randomString(BASE62, 32)}`;
}

export function generateCliToken(): string {
  return `rty_cli_${randomString(BASE62, 40)}`;
}

export function generateDeviceCode(): string {
  return randomString(BASE62, 40);
}

export function generateUserCode(): string {
  const s = randomString(USER_CODE_ALPHABET, 8);
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

export function generateInviteCode(): string {
  return randomString(INVITE_CODE_ALPHABET, 10);
}

export function isApiKey(value: string): boolean {
  return API_KEY_RE.test(value);
}

/** The environment a Routy key was issued for, from its prefix; null if not a Routy key. */
export function environmentOfApiKey(key: string): EnvironmentName | null {
  const m = API_KEY_RE.exec(key);
  return m ? envFromShort(m[1]!) : null;
}

/**
 * Everything up to and including the second `_`, plus the first 4 secret characters,
 * e.g. `rty_dev_Ab3x`. Shown as `rty_dev_Ab3x••••`.
 */
export function displayPrefix(key: string): string {
  if (!API_KEY_RE.test(key)) throw new Error("not a Routy API key");
  const secondUnderscore = key.indexOf("_", key.indexOf("_") + 1);
  return key.slice(0, secondUnderscore + 1 + 4);
}

import { decodeMasterKey } from "@routy/shared";

/**
 * The credential master key in use (C6, C15): ROUTY_CREDENTIALS_KEY_CURRENT names the version,
 * ROUTY_CREDENTIALS_KEY_V{n} holds the base64 key. Errors never include a key.
 */
export function currentCredentialsKey(env: Readonly<Record<string, string | undefined>> = process.env): { version: number; keyB64: string } {
  const version = Number(env.ROUTY_CREDENTIALS_KEY_CURRENT);
  if (!Number.isInteger(version) || version < 1) throw new Error("ROUTY_CREDENTIALS_KEY_CURRENT must be a positive integer");
  const keyB64 = env[`ROUTY_CREDENTIALS_KEY_V${version}`];
  if (!keyB64) throw new Error(`ROUTY_CREDENTIALS_KEY_V${version} is not set`);
  decodeMasterKey(keyB64, `ROUTY_CREDENTIALS_KEY_V${version}`);
  return { version, keyB64 };
}

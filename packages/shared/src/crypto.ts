import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Provider credential encryption, contract C6: AES-256-GCM bound to its row by the AAD. */

export const IV_BYTES = 12;
export const AUTH_TAG_BYTES = 16;

export interface EncryptedCredential {
  /** Ciphertext without the tag. */
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  keyVersion: number;
  /** Last 4 characters of the (trimmed) plaintext, for display. */
  last4: string;
}

/** `routy:provider_credential:v1:{credential_id}:{project_id}`, lowercase uuids. */
export function credentialAad(credentialId: string, projectId: string): Buffer {
  return Buffer.from(
    `routy:provider_credential:v1:${credentialId.toLowerCase()}:${projectId.toLowerCase()}`,
    "utf8",
  );
}

/**
 * Decodes a `ROUTY_CREDENTIALS_KEY_V{n}` value. Errors never include the value itself.
 */
export function decodeMasterKey(keyB64: string, name = "credentials key"): Buffer {
  const key = Buffer.from(keyB64.trim(), "base64");
  if (key.length !== 32) {
    throw new Error(`${name} must be the base64 of exactly 32 bytes`);
  }
  return key;
}

export function encryptCredential(input: {
  plaintext: string;
  credentialId: string;
  projectId: string;
  keyVersion: number;
  keyB64: string;
  /** Tests only (the C6 vector). Production always uses a fresh random IV. */
  iv?: Buffer;
}): EncryptedCredential {
  const plaintext = input.plaintext.trim();
  if (plaintext.length < 4) throw new Error("provider key is too short");
  if (!Number.isInteger(input.keyVersion) || input.keyVersion < 1) {
    throw new Error("keyVersion must be a positive integer");
  }
  const iv = input.iv ?? randomBytes(IV_BYTES);
  if (iv.length !== IV_BYTES) throw new Error(`iv must be ${IV_BYTES} bytes`);

  const cipher = createCipheriv("aes-256-gcm", decodeMasterKey(input.keyB64), iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  cipher.setAAD(credentialAad(input.credentialId, input.projectId));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return {
    ciphertext,
    iv,
    authTag: cipher.getAuthTag(),
    keyVersion: input.keyVersion,
    last4: plaintext.slice(-4),
  };
}

/** Throws if the key, AAD, IV, tag or ciphertext don't match. */
export function decryptCredential(input: {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  credentialId: string;
  projectId: string;
  keyB64: string;
}): string {
  const decipher = createDecipheriv("aes-256-gcm", decodeMasterKey(input.keyB64), input.iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  decipher.setAAD(credentialAad(input.credentialId, input.projectId));
  decipher.setAuthTag(input.authTag);
  return Buffer.concat([decipher.update(input.ciphertext), decipher.final()]).toString("utf8");
}

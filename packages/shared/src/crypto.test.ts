import { describe, expect, it } from "vitest";
import { decodeMasterKey, decryptCredential, encryptCredential } from "./crypto";

// Contract C6 test vector.
const V = {
  keyB64: "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
  iv: Buffer.from("a0a1a2a3a4a5a6a7a8a9aaab", "hex"),
  credentialId: "11111111-2222-4333-8444-555555555555",
  projectId: "66666666-7777-4888-9999-aaaaaaaaaaaa",
  plaintext: "sk-test-routy-vector-0001",
  ciphertext: Buffer.from("9573515920b87692100af2a77e57b6bb13d83662bf87725cad", "hex"),
  authTag: Buffer.from("5c41244d68e1eb55d0319ed1b1ca3b78", "hex"),
};

const decryptVector = (overrides: Partial<Parameters<typeof decryptCredential>[0]> = {}) =>
  decryptCredential({
    ciphertext: V.ciphertext,
    iv: V.iv,
    authTag: V.authTag,
    credentialId: V.credentialId,
    projectId: V.projectId,
    keyB64: V.keyB64,
    ...overrides,
  });

describe("C6 vector", () => {
  it("decrypts", () => {
    expect(decryptVector()).toBe(V.plaintext);
  });

  it("encrypts to the vector with the vector's IV", () => {
    const out = encryptCredential({
      plaintext: V.plaintext,
      credentialId: V.credentialId,
      projectId: V.projectId,
      keyVersion: 1,
      keyB64: V.keyB64,
      iv: V.iv,
    });
    expect(out.ciphertext.toString("hex")).toBe(V.ciphertext.toString("hex"));
    expect(out.authTag.toString("hex")).toBe(V.authTag.toString("hex"));
    expect(out.last4).toBe("0001");
    expect(out.keyVersion).toBe(1);
  });

  it("is case-insensitive in the uuids (AAD uses lowercase)", () => {
    expect(
      decryptVector({ credentialId: V.credentialId.toUpperCase(), projectId: V.projectId.toUpperCase() }),
    ).toBe(V.plaintext);
  });
});

describe("tampering fails", () => {
  const flip = (b: Buffer, i = 0) => {
    const c = Buffer.from(b);
    c[i] = c[i]! ^ 0x01;
    return c;
  };

  it("wrong credential id (AAD)", () => {
    expect(() => decryptVector({ credentialId: "11111111-2222-4333-8444-555555555556" })).toThrow();
  });
  it("wrong project id (ciphertext copied to another project)", () => {
    expect(() => decryptVector({ projectId: "66666666-7777-4888-9999-aaaaaaaaaaab" })).toThrow();
  });
  it("flipped tag byte", () => {
    expect(() => decryptVector({ authTag: flip(V.authTag, 15) })).toThrow();
  });
  it("flipped ciphertext byte", () => {
    expect(() => decryptVector({ ciphertext: flip(V.ciphertext, 3) })).toThrow();
  });
  it("wrong IV", () => {
    expect(() => decryptVector({ iv: flip(V.iv) })).toThrow();
  });
  it("wrong master key", () => {
    expect(() => decryptVector({ keyB64: Buffer.alloc(32, 7).toString("base64") })).toThrow();
  });
});

describe("encryptCredential", () => {
  const base = {
    credentialId: V.credentialId,
    projectId: V.projectId,
    keyVersion: 2,
    keyB64: V.keyB64,
  };

  it("trims the plaintext and round-trips with a fresh IV each time", () => {
    const a = encryptCredential({ ...base, plaintext: "  sk-live-abcdef1234\n" });
    const b = encryptCredential({ ...base, plaintext: "sk-live-abcdef1234" });
    expect(a.iv).toHaveLength(12);
    expect(a.authTag).toHaveLength(16);
    expect(a.iv.equals(b.iv)).toBe(false);
    expect(a.last4).toBe("1234");
    expect(decryptCredential({ ...base, ...a })).toBe("sk-live-abcdef1234");
  });

  it("rejects bad master keys without echoing them", () => {
    const secret = Buffer.alloc(16, 9).toString("base64");
    expect(() => decodeMasterKey(secret, "ROUTY_CREDENTIALS_KEY_V1")).toThrow(
      /ROUTY_CREDENTIALS_KEY_V1 must be the base64 of exactly 32 bytes/,
    );
    try {
      decodeMasterKey(secret);
    } catch (e) {
      expect(String(e)).not.toContain(secret);
    }
  });

  it("rejects empty keys and bad versions", () => {
    expect(() => encryptCredential({ ...base, plaintext: "   " })).toThrow();
    expect(() => encryptCredential({ ...base, keyVersion: 0, plaintext: "sk-abcdef" })).toThrow();
  });
});

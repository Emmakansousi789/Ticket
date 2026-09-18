import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
import { env } from "../config/env.js";

/**
 * Envelope encryption for secrets at rest (OAuth tokens, health payloads).
 *
 * Layout of an encrypted value:
 *   v1:<wrappedKeyB64>:<ivB64>:<ciphertextAndTagB64>
 * A random per-row data key (DEK) encrypts the plaintext with AES-256-GCM; the
 * DEK is wrapped with the master key (KEK) from DATA_ENCRYPTION_KEY. In
 * production the KEK is a KMS-wrapped key; the format is stable so only KEK
 * acquisition changes.
 */

const VERSION = "v1";
const IV_LEN = 12;
const KEY_LEN = 32;
const TAG_LEN = 16;

function kek(): Buffer {
  const raw = Buffer.from(env.DATA_ENCRYPTION_KEY, "utf8");
  return createHash("sha256").update(raw).digest(); // 32 bytes
}

const DEK_AAD = Buffer.from("freebuff:dek", "utf8"); // historical AAD — do NOT rename: renaming invalidates all previously encrypted data

function wrapDek(dek: Buffer): Buffer {
  const cipher = createCipheriv("aes-256-gcm", kek(), Buffer.alloc(IV_LEN));
  cipher.setAAD(DEK_AAD);
  const ciphertext = cipher.update(dek);
  cipher.final();
  return Buffer.concat([ciphertext, cipher.getAuthTag()]);
}

function unwrapDek(wrapped: Buffer): Buffer {
  const tag = wrapped.subarray(wrapped.length - TAG_LEN);
  const ciphertext = wrapped.subarray(0, wrapped.length - TAG_LEN);
  const decipher = createDecipheriv("aes-256-gcm", kek(), Buffer.alloc(IV_LEN));
  decipher.setAAD(DEK_AAD);
  decipher.setAuthTag(tag);
  const plaintext = decipher.update(ciphertext);
  decipher.final(); // throws on auth failure
  return plaintext;
}

export function encryptSecret(plaintext: string): string {
  const dek = randomBytes(KEY_LEN);
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", dek, iv);
  const ciphertext = cipher.update(plaintext, "utf8");
  cipher.final();
  const body = Buffer.concat([ciphertext, cipher.getAuthTag()]);
  const wrapped = wrapDek(dek);
  return [VERSION, wrapped.toString("base64"), iv.toString("base64"), body.toString("base64")].join(
    ":",
  );
}

export function decryptSecret(encoded: string): string {
  const parts = encoded.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error("Unsupported secret format");
  }
  const wrapped = Buffer.from(parts[1]!, "base64");
  const iv = Buffer.from(parts[2]!, "base64");
  const body = Buffer.from(parts[3]!, "base64");

  const dek = unwrapDek(wrapped);
  const tag = body.subarray(body.length - TAG_LEN);
  const ciphertext = body.subarray(0, body.length - TAG_LEN);
  const decipher = createDecipheriv("aes-256-gcm", dek, iv);
  decipher.setAuthTag(tag);
  const plaintext = decipher.update(ciphertext);
  decipher.final(); // throws on auth failure
  return plaintext.toString("utf8");
}

/** Encrypt an arbitrary JSON value for health payloads stored in the timeline. */
export function encryptJson(value: unknown): string {
  return encryptSecret(JSON.stringify(value));
}

export function decryptJson<T>(encoded: string): T {
  return JSON.parse(decryptSecret(encoded)) as T;
}

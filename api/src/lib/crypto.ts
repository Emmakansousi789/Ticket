import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { env } from "../config/env.js";

/**
 * Encryption for per-user AI provider keys at rest (see user_ai_settings).
 *
 * Direct AES-256-GCM with a random 96-bit IV and the 128-bit GCM tag appended.
 * The 256-bit key is derived from ENCRYPTION_KEY (a server-side env secret)
 * via SHA-256, matching the app's dependency-free approach.
 *
 * Layout: v1:<ivB64>:<ciphertextAndTagB64>
 * The value is decrypted only in-memory at call time and never logged or
 * returned by any API endpoint.
 */

const VERSION = "v1";
const IV_LEN = 12;
const TAG_LEN = 16;

function key(): Buffer {
  return createHash("sha256").update(env.ENCRYPTION_KEY, "utf8").digest();
}

export function encrypt(value: string): string {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = cipher.update(value, "utf8");
  cipher.final();
  const body = Buffer.concat([ciphertext, cipher.getAuthTag()]);
  return [VERSION, iv.toString("base64"), body.toString("base64")].join(":");
}

export function decrypt(encoded: string): string {
  const parts = encoded.split(":");
  if (parts.length !== 3 || parts[0] !== VERSION) {
    throw new Error("Unsupported encrypted value format");
  }
  const iv = Buffer.from(parts[1]!, "base64");
  const body = Buffer.from(parts[2]!, "base64");
  if (body.length < TAG_LEN) {
    throw new Error("Encrypted value is truncated");
  }
  const tag = body.subarray(body.length - TAG_LEN);
  const ciphertext = body.subarray(0, body.length - TAG_LEN);
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  const plaintext = decipher.update(ciphertext);
  decipher.final(); // throws on auth failure (tampering / wrong key)
  return plaintext.toString("utf8");
}

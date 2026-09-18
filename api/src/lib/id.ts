import { randomBytes, randomInt, randomUUID, createHash } from "node:crypto";

export function id(): string {
  return randomUUID();
}

/** Opaque, URL-safe secret for refresh tokens and OAuth state values. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Hash a refresh token before it is stored; tokens are never stored raw. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A fixed-length numeric verification code (e.g. the 6-digit signup code). */
export function numericCode(digits = 6): string {
  const max = 10 ** digits;
  return randomInt(0, max).toString().padStart(digits, "0");
}

/** Short, human-friendly code for coach invitations (no ambiguous chars). */
export function coachCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length]!;
  return out;
}

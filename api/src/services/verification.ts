import { createHmac, timingSafeEqual } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { verificationCodes } from "../db/schema.js";
import { Errors } from "../lib/errors.js";
import { id, numericCode } from "../lib/id.js";
import { sendVerificationCode } from "./mailer.js";

/**
 * A 6-digit code is only ~1M possibilities, so a plain SHA-256 would be
 * brute-forceable offline if the table ever leaked. HMAC with the server
 * secret makes the stored hash useless without JWT_SECRET; expiry, the attempt
 * cap, and per-IP rate limits defend the online path.
 */
function hashCode(code: string): string {
  return createHmac("sha256", env.JWT_SECRET).update(code).digest("hex");
}

function codesMatch(stored: string, presented: string): boolean {
  const a = Buffer.from(stored, "hex");
  const b = Buffer.from(hashCode(presented), "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Issue (or, when inside the resend cooldown, refuse to re-issue) a
 * verification code for an email address and deliver it via the mailer.
 */
export async function issueVerificationCode(
  email: string,
): Promise<{ expiresIn: number; resendAfter: number }> {
  const latest = await db
    .select({ createdAt: verificationCodes.createdAt })
    .from(verificationCodes)
    .where(
      and(
        eq(verificationCodes.email, email),
        eq(verificationCodes.purpose, "email_verify"),
        isNull(verificationCodes.consumedAt),
      ),
    )
    .orderBy(desc(verificationCodes.createdAt))
    .limit(1);

  if (latest[0]) {
    const elapsed = Date.now() - latest[0].createdAt.getTime();
    const cooldownMs = env.OTP_RESEND_COOLDOWN_SECONDS * 1000;
    if (elapsed < cooldownMs) {
      throw Errors.rateLimited(
        `A code was recently sent. Try again in ${Math.ceil((cooldownMs - elapsed) / 1000)}s.`,
      );
    }
  }

  const code = numericCode(6);
  await db.insert(verificationCodes).values({
    id: id(),
    email,
    codeHash: hashCode(code),
    purpose: "email_verify",
    maxAttempts: env.OTP_MAX_ATTEMPTS,
    expiresAt: new Date(Date.now() + env.OTP_TTL_MINUTES * 60_000),
  });

  await sendVerificationCode(email, code);

  return {
    expiresIn: env.OTP_TTL_MINUTES * 60,
    resendAfter: env.OTP_RESEND_COOLDOWN_SECONDS,
  };
}

/**
 * Verify a presented code against the newest unconsumed code for the email.
 * Increments the attempt counter on failure; consumes the code on success.
 * Returns false for missing/expired/over-attempt/wrong codes without
 * distinguishing between them (avoids leaking which condition failed).
 */
export async function verifyEmailCode(email: string, code: string): Promise<boolean> {
  const rows = await db
    .select()
    .from(verificationCodes)
    .where(
      and(
        eq(verificationCodes.email, email),
        eq(verificationCodes.purpose, "email_verify"),
        isNull(verificationCodes.consumedAt),
      ),
    )
    .orderBy(desc(verificationCodes.createdAt))
    .limit(1);

  const row = rows[0];
  if (!row) return false;
  if (row.expiresAt.getTime() < Date.now()) return false;
  if (row.attemptCount >= row.maxAttempts) return false;

  if (!codesMatch(row.codeHash, code)) {
    await db
      .update(verificationCodes)
      .set({ attemptCount: row.attemptCount + 1 })
      .where(eq(verificationCodes.id, row.id));
    return false;
  }

  await db
    .update(verificationCodes)
    .set({ consumedAt: new Date() })
    .where(eq(verificationCodes.id, row.id));
  return true;
}

import { and, eq, isNull } from "drizzle-orm";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { refreshTokens, users, type User } from "../db/schema.js";
import { Errors } from "../lib/errors.js";
import { hashToken, id, randomToken } from "../lib/id.js";
import { signAccessToken } from "./jwt.js";

const REFRESH_TTL_MS = env.REFRESH_TOKEN_TTL_DAYS * 86_400_000;

export type TokenPair = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

export async function issueTokens(
  user: User,
  opts: { userAgent?: string; familyId?: string } = {},
): Promise<TokenPair> {
  const accessToken = await signAccessToken({
    sub: user.id,
    role: user.role,
    email: user.email,
    timezone: user.timezone,
    unitPreference: user.unitPreference,
  });

  const refreshToken = randomToken();
  const familyId = opts.familyId ?? id();
  await db.insert(refreshTokens).values({
    id: id(),
    userId: user.id,
    tokenHash: hashToken(refreshToken),
    familyId,
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    userAgent: opts.userAgent ?? null,
  });

  return { accessToken, refreshToken, expiresIn: env.ACCESS_TOKEN_TTL_SECONDS };
}

/**
 * Rotate a refresh token. Detects reuse (a token that was already rotated) and
 * revokes the entire family — the standard refresh-token-reuse mitigation.
 */
export async function rotateRefreshToken(
  presentedToken: string,
  userAgent?: string,
): Promise<{ user: User; tokens: TokenPair }> {
  const presentedHash = hashToken(presentedToken);
  const rows = await db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, presentedHash))
    .limit(1);
  const stored = rows[0];
  if (!stored) throw Errors.unauthorized("Invalid refresh token");

  if (stored.revokedAt) {
    // Reuse detected: burn the whole family.
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.familyId, stored.familyId));
    throw Errors.unauthorized("Refresh token reuse detected");
  }
  if (stored.expiresAt.getTime() < Date.now()) {
    throw Errors.unauthorized("Refresh token expired");
  }

  const [user] = await db.select().from(users).where(eq(users.id, stored.userId)).limit(1);
  if (!user) throw Errors.unauthorized();

  // Revoke the presented token and mint a new one in the same family.
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date(), rotatedFromId: stored.id })
    .where(eq(refreshTokens.id, stored.id));

  const tokens = await issueTokens(user, {
    userAgent,
    familyId: stored.familyId,
  });
  return { user, tokens };
}

export async function revokeRefreshToken(presentedToken: string): Promise<void> {
  const presentedHash = hashToken(presentedToken);
  const rows = await db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, presentedHash))
    .limit(1);
  const stored = rows[0];
  if (!stored) return; // idempotent logout
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(eq(refreshTokens.familyId, stored.familyId));
}

export async function findActiveFamily(familyId: string): Promise<number> {
  return (
    await db
      .select()
      .from(refreshTokens)
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)))
  ).length;
}

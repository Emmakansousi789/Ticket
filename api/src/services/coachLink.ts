import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { coachClientLinks, coachCodes, users } from "../db/schema.js";
import { Errors } from "../lib/errors.js";
import { id } from "../lib/id.js";

/**
 * Coach-code linking, shared by the signup route and the /onboarding route so
 * an athlete can connect to their coach either at registration or on the
 * onboarding "metrics" step.
 */

/** Normalize a user-typed coach code: trim + uppercase (codes are case-insensitive). */
export function normalizeCoachCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/** Validate the *shape* of a coach code independently of the database. */
export const coachCodeSchema = z
  .string()
  .trim()
  .min(4, "Coach code is too short")
  .max(24, "Coach code is too long")
  .toUpperCase()
  .regex(/^[A-Z0-9-]+$/, "Coach code contains invalid characters");

export type RedeemedLink = {
  status: "connected" | "already_connected";
  link: typeof coachClientLinks.$inferSelect;
  /** The coach whose code was redeemed, so clients can show a confirmation. */
  coach: { id: string; displayName: string };
};

/**
 * Redeem a coach code on behalf of `clientId`, creating the active link when
 * valid. Mirrors the /coach/connect flow: each redemption consumes an attempt,
 * expired/over-attempt/self-link/unknown codes throw VALIDATION errors.
 */
export async function redeemCoachCode(rawCode: string, clientId: string): Promise<RedeemedLink> {
  const code = normalizeCoachCode(rawCode);
  const [row] = await db.select().from(coachCodes).where(eq(coachCodes.code, code)).limit(1);
  if (!row) throw Errors.validation("Invalid coach code");

  if (row.coachId === clientId) {
    throw Errors.validation("You cannot link to your own account");
  }
  // NULL expires_at = permanent code (never expires).
  if (!row.active || (row.expiresAt !== null && row.expiresAt.getTime() < Date.now())) {
    throw Errors.validation("This coach code has expired");
  }

  const [coach] = await db.select().from(users).where(eq(users.id, row.coachId)).limit(1);
  if (!coach || coach.role !== "coach") {
    throw Errors.validation("Invalid coach code");
  }

  const [existing] = await db
    .select()
    .from(coachClientLinks)
    .where(and(eq(coachClientLinks.coachId, row.coachId), eq(coachClientLinks.clientId, clientId)))
    .limit(1);
  if (existing) {
    return {
      status: "already_connected",
      link: existing,
      coach: { id: coach.id, displayName: coach.displayName },
    };
  }

  const [link] = await db
    .insert(coachClientLinks)
    .values({
      id: id(),
      coachId: row.coachId,
      clientId,
      status: "active",
      connectedAt: new Date(),
    })
    .returning();

  return {
    status: "connected",
    link: link!,
    coach: { id: coach.id, displayName: coach.displayName },
  };
}

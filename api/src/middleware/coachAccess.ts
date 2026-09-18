import { and, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { coachClientLinks, userBlocks } from "../db/schema.js";
import { Errors } from "../lib/errors.js";

/**
 * Pure authorization decision: only an `active` link grants a coach access to
 * a client's data. Exported for unit tests.
 */
export function isActiveLink(link: { status: string } | null | undefined): boolean {
  return link?.status === "active";
}

/**
 * Server-side guard: a coach may only read a client's data through an ACTIVE
 * link. The client id is never trusted from the request body — the link table
 * is the single source of truth.
 */
export async function requireActiveLink(coachId: string, clientId: string): Promise<void> {
  const [link] = await db
    .select()
    .from(coachClientLinks)
    .where(
      and(
        eq(coachClientLinks.coachId, coachId),
        eq(coachClientLinks.clientId, clientId),
        eq(coachClientLinks.status, "active"),
      ),
    )
    .limit(1);
  if (!isActiveLink(link)) {
    throw Errors.forbidden("No active coaching link with this client");
  }

  const [blocked] = await db
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(and(eq(userBlocks.blockedId, clientId), eq(userBlocks.blockerId, coachId)))
    .limit(1);
  const [reverseBlocked] = await db
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(and(eq(userBlocks.blockedId, coachId), eq(userBlocks.blockerId, clientId)))
    .limit(1);
  if (blocked || reverseBlocked) {
    throw Errors.forbidden("This coaching connection is blocked");
  }
}

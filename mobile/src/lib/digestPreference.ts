import type { StorageLike } from "./walkthrough";

/**
 * Weekly digest mode — collapses the Feed into one quiet weekly card for
 * people who find daily logging anxiety-inducing. Pure + storage injected
 * so the persistence logic is unit-testable under Node.
 */

const DIGEST_KEY = "ticket.feed_digest";

export async function isDigestMode(storage: StorageLike): Promise<boolean> {
  return (await storage.getItem(DIGEST_KEY)) === "1";
}

export async function setDigestMode(storage: StorageLike, on: boolean): Promise<void> {
  await storage.setItem(DIGEST_KEY, on ? "1" : "0");
}

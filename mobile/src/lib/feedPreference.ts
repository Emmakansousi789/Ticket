import type { StorageLike } from "./walkthrough";

/**
 * Whether the Feed tab is hidden from the bottom navigation. Pure + storage
 * injected so the persistence logic is unit-testable under Node; the device
 * binding lives in `PreferencesContext` via the shared secure store.
 */

const FEED_HIDDEN_KEY = "ticket.feed_hidden";

export async function isFeedHidden(storage: StorageLike): Promise<boolean> {
  return (await storage.getItem(FEED_HIDDEN_KEY)) === "1";
}

export async function setFeedHidden(storage: StorageLike, hidden: boolean): Promise<void> {
  await storage.setItem(FEED_HIDDEN_KEY, hidden ? "1" : "0");
}

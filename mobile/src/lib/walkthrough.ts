/**
 * Walkthrough "seen" state. The core is a pure, storage-injected helper so the
 * persistence logic can be unit-tested under Node without importing React
 * Native or expo-secure-store. `walkthroughStorage.ts` binds it to the device
 * keychain.
 */

export type StorageLike = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

const SEEN_KEY = "ticket.walkthrough_seen";

export async function isWalkthroughSeen(storage: StorageLike): Promise<boolean> {
  return (await storage.getItem(SEEN_KEY)) === "1";
}

export async function markWalkthroughSeen(storage: StorageLike): Promise<void> {
  await storage.setItem(SEEN_KEY, "1");
}

import type { StorageLike } from "./walkthrough";
import { pendingItems, removeItem, type OfflineItem } from "./offlineQueue";
import { backoffDelay } from "./backoff";

/**
 * Resilient drain for the offline outbox. Replays each pending item up to
 * `maxAttemptsPerItem` times with exponential backoff between attempts, and
 * only removes an item after a confirmed success — so a dropped connection
 * never loses a journal entry or coach note.
 *
 * Pure and dependency-injected (storage + replay + timing) so the retry
 * behavior is unit-testable under Node; the device wiring that calls the real
 * API lives in `syncQueue.ts`.
 */

export type ReplayFn = (item: OfflineItem) => Promise<boolean>;

export type DrainResult = {
  attempted: number;
  synced: number;
  remaining: number;
};

export type DrainOptions = {
  maxAttemptsPerItem?: number;
  /** Delay between attempts; defaults to exponential backoff. */
  backoff?: (attempt: number) => number;
  sleep?: (ms: number) => Promise<void>;
  /** If this returns true mid-drain (e.g. app backgrounded), stop early. */
  shouldStop?: () => boolean;
};

export async function drainQueue(
  storage: StorageLike,
  replay: ReplayFn,
  opts: DrainOptions = {},
): Promise<DrainResult> {
  const maxAttemptsPerItem = opts.maxAttemptsPerItem ?? 3;
  const backoff = opts.backoff ?? backoffDelay;
  const sleep = opts.sleep ?? (async () => {});
  const shouldStop = opts.shouldStop ?? (() => false);

  const items = await pendingItems(storage);
  let synced = 0;
  let remaining = 0;

  for (const item of items) {
    if (shouldStop()) {
      remaining++;
      continue;
    }

    let ok = false;
    for (let attempt = 1; attempt <= maxAttemptsPerItem; attempt++) {
      try {
        ok = await replay(item);
      } catch {
        ok = false;
      }
      if (ok) break;
      if (attempt < maxAttemptsPerItem) {
        const delay = backoff(attempt);
        if (delay > 0) await sleep(delay);
      }
    }

    if (ok) {
      await removeItem(storage, item.id);
      synced++;
    } else {
      remaining++;
    }
  }

  return { attempted: items.length, synced, remaining };
}

import type { StorageLike } from "./walkthrough";

/**
 * Offline outbox. User inputs (journal drafts, coach notes) are written here
 * first so they survive a network failure or a killed app, then drained and
 * synced to the backend once connectivity returns.
 *
 * Pure and storage-injected (like the other `src/lib` helpers) so the queue
 * logic is unit-testable under Node; the device binding lives in
 * `fileStore.ts` (a file-backed `StorageLike`) rather than the secure store,
 * which has a ~2KB per-entry limit and is reserved for tokens/credentials.
 */

export type OfflineItemKind = "journal_draft" | "coach_note";

export type OfflineItem = {
  id: string;
  kind: OfflineItemKind;
  createdAt: string;
  /** Whatever is needed to replay the write once online. */
  payload: unknown;
};

const QUEUE_KEY = "ticket.offline_queue";

function isOfflineItem(v: unknown): v is OfflineItem {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    (o.kind === "journal_draft" || o.kind === "coach_note") &&
    typeof o.createdAt === "string"
  );
}

async function writeItems(storage: StorageLike, items: OfflineItem[]): Promise<void> {
  await storage.setItem(QUEUE_KEY, JSON.stringify(items));
}

/** Items waiting to sync, oldest first. */
export async function pendingItems(storage: StorageLike): Promise<OfflineItem[]> {
  const raw = await storage.getItem(QUEUE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter(isOfflineItem);
    }
  } catch {
    // corrupt queue — reset rather than crash
  }
  return [];
}

export async function enqueueItem(storage: StorageLike, item: OfflineItem): Promise<void> {
  const items = await pendingItems(storage);
  await writeItems(storage, [...items, item]);
}

/** Remove a single item after it has been synced (or discarded). */
export async function removeItem(storage: StorageLike, id: string): Promise<void> {
  const items = await pendingItems(storage);
  await writeItems(
    storage,
    items.filter((i) => i.id !== id),
  );
}

export async function clearQueue(storage: StorageLike): Promise<void> {
  await writeItems(storage, []);
}

/** Stable, collision-resistant id for an offline item. */
export function newItemId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

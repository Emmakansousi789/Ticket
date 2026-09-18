import { api } from "../api/client";
import { offlineStore } from "./fileStore";
import { drainQueue } from "./retryQueue";
import { pendingItems, type OfflineItem } from "./offlineQueue";

/**
 * Device binding that replays offline-queue items against the real API.
 * `retryQueue.ts` owns the retry/backoff mechanics (pure + tested); this file
 * just describes how each item kind is replayed.
 */

async function replayItem(item: OfflineItem): Promise<boolean> {
  try {
    if (item.kind === "journal_draft") {
      const p = (item.payload ?? {}) as Record<string, unknown>;
      // Drop the on-device `structured` preview; the server re-parses the
      // original text/audio/image payload authoritatively.
      const { structured: _structured, ...body } = p;
      await api("/ai/log", { method: "POST", body });
      return true;
    }
    if (item.kind === "coach_note") {
      const p = (item.payload ?? {}) as { clientId: string; body: string };
      await api(`/coach/clients/${p.clientId}/notes`, {
        method: "POST",
        body: { body: p.body },
      });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Drain the outbox; returns how many items synced. */
export async function syncOfflineQueue(): Promise<number> {
  const result = await drainQueue(offlineStore, replayItem);
  return result.synced;
}

/** Number of items currently waiting to sync. */
export async function pendingOfflineCount(): Promise<number> {
  return (await pendingItems(offlineStore)).length;
}

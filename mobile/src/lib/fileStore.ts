import * as FileSystem from "expo-file-system";
import type { StorageLike } from "./walkthrough";

/**
 * Device binding for the offline data store (journal drafts, coach notes, the
 * offline outbox). Backed by a single JSON file in the app document directory
 * via expo-file-system, because the secure store is reserved for tokens and
 * has a small per-entry size limit that large journal payloads would exceed.
 *
 * This mirrors the `walkthroughStorage.ts` pattern (a `StorageLike` binding),
 * but on the file system rather than the keychain. Not imported from Node
 * tests — the pure logic lives in `offlineQueue.ts`.
 */

const FILE_NAME = "ticket-offline.json";

function fileUri(): string {
  return `${FileSystem.documentDirectory}${FILE_NAME}`;
}

async function readAll(): Promise<Record<string, string>> {
  try {
    const info = await FileSystem.getInfoAsync(fileUri());
    if (!info.exists) return {};
    const text = await FileSystem.readAsStringAsync(fileUri());
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
  } catch {
    // missing or corrupt file — start fresh
  }
  return {};
}

async function writeAll(map: Record<string, string>): Promise<void> {
  await FileSystem.writeAsStringAsync(fileUri(), JSON.stringify(map));
}

/** File-backed `StorageLike` for offline data. */
export const offlineStore: StorageLike = {
  async getItem(key: string): Promise<string | null> {
    const map = await readAll();
    return map[key] ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    const map = await readAll();
    map[key] = value;
    await writeAll(map);
  },
};

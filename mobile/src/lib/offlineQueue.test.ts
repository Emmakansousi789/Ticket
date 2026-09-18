import assert from "node:assert/strict";
import { test } from "node:test";
import type { StorageLike } from "./walkthrough.js";
import { clearQueue, enqueueItem, newItemId, pendingItems, removeItem } from "./offlineQueue.js";

function memoryStore(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

test("queue is empty by default", async () => {
  assert.deepEqual(await pendingItems(memoryStore()), []);
});

test("enqueue adds items oldest-first", async () => {
  const store = memoryStore();
  await enqueueItem(store, {
    id: "a",
    kind: "journal_draft",
    createdAt: "2026-08-21T10:00:00Z",
    payload: { text: "squat 100x5" },
  });
  await enqueueItem(store, {
    id: "b",
    kind: "coach_note",
    createdAt: "2026-08-21T10:01:00Z",
    payload: { clientId: "c1", body: "keep pushing" },
  });
  const items = await pendingItems(store);
  assert.equal(items.length, 2);
  assert.equal(items[0]!.id, "a");
  assert.equal(items[1]!.id, "b");
  assert.equal(items[1]!.kind, "coach_note");
});

test("removeItem deletes only the matching item", async () => {
  const store = memoryStore();
  await enqueueItem(store, { id: "a", kind: "journal_draft", createdAt: "x", payload: {} });
  await enqueueItem(store, { id: "b", kind: "coach_note", createdAt: "x", payload: {} });
  await removeItem(store, "a");
  const items = await pendingItems(store);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.id, "b");
});

test("clearQueue empties the queue", async () => {
  const store = memoryStore();
  await enqueueItem(store, { id: "a", kind: "journal_draft", createdAt: "x", payload: {} });
  await clearQueue(store);
  assert.deepEqual(await pendingItems(store), []);
});

test("corrupt queue data resets to empty instead of throwing", async () => {
  const store = memoryStore();
  await store.setItem("ticket.offline_queue", "{not json");
  assert.deepEqual(await pendingItems(store), []);
});

test("newItemId is unique", () => {
  const ids = new Set(Array.from({ length: 100 }, () => newItemId()));
  assert.equal(ids.size, 100);
});

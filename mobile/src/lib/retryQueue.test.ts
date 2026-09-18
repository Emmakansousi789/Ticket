import assert from "node:assert/strict";
import { test } from "node:test";
import type { StorageLike } from "./walkthrough.js";
import { backoffDelay } from "./backoff.js";
import { drainQueue } from "./retryQueue.js";
import { enqueueItem, pendingItems } from "./offlineQueue.js";

function memoryStore(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

const noSleep = async () => {};
const noBackoff = () => 0;

test("backoffDelay grows and stays within bounds", () => {
  const a = backoffDelay(1, 1000, 60000, 0); // jitter 0 for determinism
  const b = backoffDelay(2, 1000, 60000, 0);
  const c = backoffDelay(3, 1000, 60000, 0);
  assert.equal(a, 1000);
  assert.equal(b, 2000);
  assert.equal(c, 4000);
  assert.ok(backoffDelay(20, 1000, 60000, 0) <= 60000);
});

test("drainQueue removes items that sync and keeps failures", async () => {
  const store = memoryStore();
  await enqueueItem(store, { id: "ok", kind: "journal_draft", createdAt: "x", payload: {} });
  await enqueueItem(store, { id: "bad", kind: "coach_note", createdAt: "x", payload: {} });

  const result = await drainQueue(store, async (item) => item.id === "ok", {
    maxAttemptsPerItem: 1,
    sleep: noSleep,
    backoff: noBackoff,
  });

  assert.deepEqual(result, { attempted: 2, synced: 1, remaining: 1 });
  const remaining = await pendingItems(store);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0]!.id, "bad");
});

test("drainQueue retries a failing item up to maxAttemptsPerItem", async () => {
  const store = memoryStore();
  await enqueueItem(store, { id: "flaky", kind: "journal_draft", createdAt: "x", payload: {} });

  let calls = 0;
  const result = await drainQueue(
    store,
    async () => {
      calls++;
      return calls >= 3;
    },
    { maxAttemptsPerItem: 3, sleep: noSleep, backoff: noBackoff },
  );

  assert.equal(calls, 3);
  assert.equal(result.synced, 1);
  assert.deepEqual(await pendingItems(store), []);
});

test("drainQueue keeps an item that never succeeds", async () => {
  const store = memoryStore();
  await enqueueItem(store, { id: "dead", kind: "coach_note", createdAt: "x", payload: {} });

  const result = await drainQueue(store, async () => false, {
    maxAttemptsPerItem: 2,
    sleep: noSleep,
    backoff: noBackoff,
  });

  assert.equal(result.synced, 0);
  assert.equal(result.remaining, 1);
  assert.equal((await pendingItems(store)).length, 1);
});

test("drainQueue swallows replay exceptions as failures", async () => {
  const store = memoryStore();
  await enqueueItem(store, { id: "throws", kind: "journal_draft", createdAt: "x", payload: {} });

  const result = await drainQueue(
    store,
    async () => {
      throw new Error("network down");
    },
    { maxAttemptsPerItem: 1, sleep: noSleep, backoff: noBackoff },
  );

  assert.equal(result.synced, 0);
  assert.equal(result.remaining, 1);
});

test("shouldStop halts draining and keeps the rest pending", async () => {
  const store = memoryStore();
  await enqueueItem(store, { id: "a", kind: "journal_draft", createdAt: "x", payload: {} });
  await enqueueItem(store, { id: "b", kind: "journal_draft", createdAt: "x", payload: {} });

  const result = await drainQueue(store, async () => true, {
    maxAttemptsPerItem: 1,
    sleep: noSleep,
    backoff: noBackoff,
    shouldStop: () => true,
  });

  assert.equal(result.synced, 0);
  assert.equal(result.remaining, 2);
});

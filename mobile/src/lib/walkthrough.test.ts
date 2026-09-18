import assert from "node:assert/strict";
import { test } from "node:test";
import { isWalkthroughSeen, markWalkthroughSeen, type StorageLike } from "./walkthrough.js";

function memoryStore(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

test("walkthrough is unseen by default", async () => {
  assert.equal(await isWalkthroughSeen(memoryStore()), false);
});

test("marking seen persists and is read back", async () => {
  const store = memoryStore();
  await markWalkthroughSeen(store);
  assert.equal(await isWalkthroughSeen(store), true);
});

test("separate stores are isolated", async () => {
  const a = memoryStore();
  const b = memoryStore();
  await markWalkthroughSeen(a);
  assert.equal(await isWalkthroughSeen(b), false);
});

test("unrelated keys do not count as seen", async () => {
  const store = memoryStore();
  await store.setItem("other_key", "1");
  assert.equal(await isWalkthroughSeen(store), false);
});

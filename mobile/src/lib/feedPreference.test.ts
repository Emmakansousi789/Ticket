import assert from "node:assert/strict";
import { test } from "node:test";
import type { StorageLike } from "./walkthrough.js";
import { isFeedHidden, setFeedHidden } from "./feedPreference.js";

function memoryStore(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

test("feed is visible by default", async () => {
  assert.equal(await isFeedHidden(memoryStore()), false);
});

test("hiding the feed persists and is read back", async () => {
  const store = memoryStore();
  await setFeedHidden(store, true);
  assert.equal(await isFeedHidden(store), true);
});

test("re-showing the feed clears the flag", async () => {
  const store = memoryStore();
  await setFeedHidden(store, true);
  await setFeedHidden(store, false);
  assert.equal(await isFeedHidden(store), false);
});

test("separate stores are isolated", async () => {
  const a = memoryStore();
  const b = memoryStore();
  await setFeedHidden(a, true);
  assert.equal(await isFeedHidden(b), false);
});

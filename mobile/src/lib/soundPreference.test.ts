import assert from "node:assert/strict";
import { test } from "node:test";
import { isSoundEnabled, setSoundEnabled } from "./soundPreference";
import type { StorageLike } from "./walkthrough";

function memoryStore(): StorageLike {
  const map = new Map<string, string>();
  return {
    async getItem(k: string) {
      return map.get(k) ?? null;
    },
    async setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

test("sound effects default off and persist toggles", async () => {
  const store = memoryStore();
  assert.equal(await isSoundEnabled(store), false);
  await setSoundEnabled(store, true);
  assert.equal(await isSoundEnabled(store), true);
  await setSoundEnabled(store, false);
  assert.equal(await isSoundEnabled(store), false);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { isDigestMode, setDigestMode } from "./digestPreference";
import type { StorageLike } from "./walkthrough";

function memoryStore(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    async getItem(k: string) {
      return map.get(k) ?? null;
    },
    async setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

test("digest mode defaults off and persists toggles", async () => {
  const store = memoryStore();
  assert.equal(await isDigestMode(store), false);
  await setDigestMode(store, true);
  assert.equal(await isDigestMode(store), true);
  await setDigestMode(store, false);
  assert.equal(await isDigestMode(store), false);
});

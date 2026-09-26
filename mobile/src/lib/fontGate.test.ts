import assert from "node:assert/strict";
import { test } from "node:test";
import { caveatFontFamily, fallBackToSystemFont, shouldHoldSplash } from "./fontGate";

test("splash holds while the face is still loading", () => {
  assert.equal(shouldHoldSplash({ loaded: false, failed: false, timedOut: false }), true);
});

test("splash releases once the face loads", () => {
  assert.equal(shouldHoldSplash({ loaded: true, failed: false, timedOut: false }), false);
});

test("splash releases on a load error instead of hanging", () => {
  assert.equal(shouldHoldSplash({ loaded: false, failed: true, timedOut: false }), false);
});

test("splash releases after the timeout", () => {
  assert.equal(shouldHoldSplash({ loaded: false, failed: false, timedOut: true }), false);
});

test("handwriting face falls back to a system family", () => {
  const before = caveatFontFamily();
  fallBackToSystemFont("System");
  const after = caveatFontFamily();

  assert.equal(before, "Caveat_400Regular");
  assert.equal(after, "System");
  // Idempotent: repeated failures must not stack or drift.
  fallBackToSystemFont("System");
  assert.equal(caveatFontFamily(), after);
});

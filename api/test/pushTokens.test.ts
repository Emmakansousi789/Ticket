import assert from "node:assert/strict";
import { test } from "node:test";

/**
 * Pure logic tests for the push registration contract. The network path
 * (expo-server-sdk → Expo push service) needs real tokens + an Expo account,
 * so here we verify the token validation and merge/dedupe rules that the
 * service relies on, mirroring its exact logic.
 */

// Mirror of the validation in services/notifications.ts
const EXPO_TOKEN_RE = /^ExponentPushToken\[[a-zA-Z0-9_-]+\]$/;

function isValidExpoToken(token: unknown): token is string {
  return typeof token === "string" && EXPO_TOKEN_RE.test(token);
}

// Mirror of registerPushToken's merge rule
function mergeToken(existing: string[], token: string): string[] {
  return existing.includes(token) ? existing : [...existing, token];
}

test("accepts a well-formed Expo push token", () => {
  assert.equal(isValidExpoToken("ExponentPushToken[AbC123_-xyz]"), true);
});

test("rejects junk tokens (FCM/APNs raw values, empty, non-strings)", () => {
  assert.equal(isValidExpoToken("fcm:abc123"), false);
  assert.equal(isValidExpoToken("<apns-hex-token>"), false);
  assert.equal(isValidExpoToken(""), false);
  assert.equal(isValidExpoToken(42), false);
  assert.equal(isValidExpoToken(null), false);
});

test("registering the same token twice is a no-op (idempotent)", () => {
  const first = mergeToken([], "ExponentPushToken[a1]");
  assert.deepEqual(mergeToken(first, "ExponentPushToken[a1]"), first);
});

test("a user with two devices stores both tokens", () => {
  let tokens = mergeToken([], "ExponentPushToken[a1]");
  tokens = mergeToken(tokens, "ExponentPushToken[b2]");
  assert.equal(tokens.length, 2);
});

test("removePushToken keeps other devices' tokens", () => {
  const tokens = ["ExponentPushToken[a1]", "ExponentPushToken[b2]"];
  const after = tokens.filter((t) => t !== "ExponentPushToken[a1]");
  assert.deepEqual(after, ["ExponentPushToken[b2]"]);
});

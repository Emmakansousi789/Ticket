import assert from "node:assert/strict";
import { test } from "node:test";
import { decryptJson, encryptJson, encryptSecret, decryptSecret } from "../src/lib/secretBox.js";

test("secret roundtrip", () => {
  const enc = encryptSecret("super-secret-token");
  assert.notEqual(enc, "super-secret-token");
  assert.equal(decryptSecret(enc), "super-secret-token");
});

test("json roundtrip", () => {
  const obj = { recoveryScore: 87, sleepHours: 7.5, tags: ["a", "b"] };
  const enc = encryptJson(obj);
  assert.deepEqual(decryptJson(enc), obj);
});

test("tampering is rejected", () => {
  const enc = encryptSecret("abc");
  const [v, wrapped, iv, body] = enc.split(":");
  const idx = Math.floor(body!.length / 2);
  const flipped = body![idx] === "A" ? "B" : "A";
  const tamperedBody = body!.slice(0, idx) + flipped + body!.slice(idx + 1);
  const tampered = [v, wrapped, iv, tamperedBody].join(":");
  assert.throws(() => decryptSecret(tampered));
});

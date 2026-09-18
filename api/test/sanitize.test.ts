import assert from "node:assert/strict";
import { test } from "node:test";
import { numericCode } from "../src/lib/id.js";
import { sanitizeNullable, sanitizeText } from "../src/lib/sanitize.js";

test("sanitizeText strips control characters and normalizes newlines", () => {
  const dirty = "line1\u0000\u001B[31mred\u0007\n\r\nline2\rline3";
  const clean = sanitizeText(dirty);
  assert.equal(clean.includes("\u0000"), false);
  assert.equal(clean.includes("\u001B"), false);
  assert.equal(clean, "line1[31mred\n\nline2\nline3");
});

test("sanitizeText caps length", () => {
  const clean = sanitizeText("a".repeat(10_000), 100);
  assert.equal(clean.length, 100);
});

test("sanitizeNullable returns null for empty-after-clean input", () => {
  assert.equal(sanitizeNullable("   "), null);
  assert.equal(sanitizeNullable(null), null);
  assert.equal(sanitizeNullable("  hello  "), "hello");
});

test("numericCode yields exactly N digits", () => {
  for (let i = 0; i < 200; i++) {
    const code = numericCode(6);
    assert.match(code, /^\d{6}$/);
  }
});

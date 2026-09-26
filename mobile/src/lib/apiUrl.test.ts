import assert from "node:assert/strict";
import { test } from "node:test";
import { missingApiUrlWarning, resolveApiUrl } from "./apiUrl";

const LOCAL = "http://localhost:4000";
const PROD = "https://ticket-kiff.onrender.com";

test("unset variable falls back to the local dev API", () => {
  assert.equal(resolveApiUrl(undefined, LOCAL), LOCAL);
  assert.equal(resolveApiUrl("", LOCAL), LOCAL);
  assert.equal(resolveApiUrl("   ", LOCAL), LOCAL);
});

test("the local sentinel resolves per platform", () => {
  assert.equal(resolveApiUrl("local", LOCAL), LOCAL);
  assert.equal(resolveApiUrl(" local ", "http://10.0.2.2:4000"), "http://10.0.2.2:4000");
});

test("a configured production URL wins and is trimmed", () => {
  assert.equal(resolveApiUrl(PROD, LOCAL), PROD);
  assert.equal(resolveApiUrl(`  ${PROD}  `, LOCAL), PROD);
});

test("only an unset or sentinel value is reported as missing", () => {
  assert.ok(missingApiUrlWarning(undefined));
  assert.ok(missingApiUrlWarning("local"));
  assert.equal(missingApiUrlWarning(PROD), null);
});

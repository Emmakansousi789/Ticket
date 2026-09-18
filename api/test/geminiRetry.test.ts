import assert from "node:assert/strict";
import { test } from "node:test";
import { parseJsonWithRetry } from "../src/services/gemini.js";
import { ApiError } from "../src/lib/errors.js";

test("parseJsonWithRetry parses valid JSON from the first attempt", async () => {
  const out = await parseJsonWithRetry(async () => '{"success": true, "entry_type": "note"}');
  assert.deepEqual(out, { success: true, entry_type: "note" });
});

test("parseJsonWithRetry retries once when the provider returns truncated JSON", async () => {
  let calls = 0;
  const out = await parseJsonWithRetry(async () => {
    calls++;
    if (calls === 1) return '{"success": true, "reason": "untermin';
    return '{"success": true, "entry_type": "workout"}';
  });
  assert.equal(calls, 2);
  assert.deepEqual(out, { success: true, entry_type: "workout" });
});

test("parseJsonWithRetry strips markdown fences before parsing", async () => {
  const out = await parseJsonWithRetry(async () => '```json\n{"success": true}\n```');
  assert.deepEqual(out, { success: true });
});

test("parseJsonWithRetry throws typed AI_PARSE_FAILED (not a raw SyntaxError) after exhausting retries", async () => {
  let calls = 0;
  await assert.rejects(
    parseJsonWithRetry(async () => {
      calls++;
      return '{"success": true, "reason": "still broken';
    }),
    (err: unknown) => {
      assert.ok(err instanceof ApiError);
      assert.equal((err as ApiError).code, "AI_PARSE_FAILED");
      assert.equal((err as ApiError).status, 422);
      assert.ok(!(err instanceof SyntaxError));
      return true;
    },
  );
  assert.equal(calls, 3); // initial attempt + 2 retries
});

test("parseJsonWithRetry re-throws non-Syntax errors without retrying", async () => {
  let calls = 0;
  await assert.rejects(
    parseJsonWithRetry(async () => {
      calls++;
      throw new Error("boom");
    }),
    /boom/,
  );
  assert.equal(calls, 1);
});

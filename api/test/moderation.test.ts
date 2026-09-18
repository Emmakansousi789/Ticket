import assert from "node:assert/strict";
import test from "node:test";
import { isReportReason, moderateUserText, REPORT_REASONS } from "../src/services/moderation.js";

test("moderation accepts clean text and normalizes it", () => {
  assert.equal(moderateUserText("  Session note\nwith detail  "), "Session note\nwith detail");
});

test("moderation rejects unsafe shared text", () => {
  assert.throws(() => moderateUserText("<script>alert(1)</script>"), /cannot be posted/);
});

test("report reasons are a closed allowlist", () => {
  assert.equal(isReportReason(REPORT_REASONS[0]), true);
  assert.equal(isReportReason("not-a-reason"), false);
});

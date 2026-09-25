import assert from "node:assert/strict";
import { test } from "node:test";
import { formatWeight, KG_PER_LB, toDisplayWeight, toKg, weightUnit } from "./units";

test("kg <-> lb conversion round-trips", () => {
  assert.equal(toKg(toDisplayWeight(100, "imperial"), "imperial") > 99.999, true);
  assert.equal(toKg(toDisplayWeight(100, "metric"), "metric"), 100);
  assert.ok(Math.abs(toKg(225, "imperial") - 225 * KG_PER_LB) < 1e-9);
});

test("unit labels follow the preference", () => {
  assert.equal(weightUnit("imperial"), "lb");
  assert.equal(weightUnit("metric"), "kg");
});

test("imperial display rounds to whole pounds, metric to one decimal", () => {
  assert.equal(formatWeight(100, "imperial"), "220 lb"); // 220.46 lb -> 220
  assert.equal(formatWeight(102.058, "imperial"), "225 lb"); // 225.0 lb -> 225
  assert.equal(formatWeight(100, "metric"), "100 kg");
  assert.equal(formatWeight(62.5, "metric"), "62.5 kg");
  assert.equal(formatWeight(60, "metric"), "60 kg");
});

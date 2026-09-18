import assert from "node:assert/strict";
import { test } from "node:test";
import {
  estimateOneRepMax,
  setE1rm,
  summarizeStrength,
  type StrengthSetRow,
} from "../src/services/e1rm.js";

test("Epley: weight * (1 + reps/30)", () => {
  assert.equal(estimateOneRepMax(100, 5), 116.7); // 100 * (1 + 5/30) = 116.67 -> 116.7
  assert.equal(estimateOneRepMax(60, 10), 80); // 60 * (1 + 10/30) = 80
});

test("e1RM is null without a positive weight and reps", () => {
  assert.equal(estimateOneRepMax(null, 5), null);
  assert.equal(estimateOneRepMax(100, null), null);
  assert.equal(estimateOneRepMax(0, 5), null);
  assert.equal(estimateOneRepMax(100, 0), null);
});

test("e1RM refuses degenerate rep counts", () => {
  assert.equal(estimateOneRepMax(100, 31), null);
  assert.equal(estimateOneRepMax(100, -1), null);
});

test("setE1rm prefers the stored value and falls back to recompute", () => {
  assert.equal(setE1rm({ weightKg: 100, reps: 5, e1rmKg: 120 }), 120);
  assert.equal(setE1rm({ weightKg: 100, reps: 5, e1rmKg: null }), 116.7);
});

const set = (
  movementId: string,
  movement: string,
  weightKg: number,
  reps: number,
  completedAt: string,
): StrengthSetRow => ({
  movementId,
  movement,
  weightKg,
  reps,
  e1rmKg: estimateOneRepMax(weightKg, reps),
  completedAt: new Date(completedAt),
});

test("summarizeStrength folds sets into best/recent/trend per movement", () => {
  const rows = [
    set("m1", "Back Squat", 100, 5, "2026-08-01T10:00:00Z"),
    set("m1", "Back Squat", 110, 3, "2026-08-10T10:00:00Z"), // 110*(1+3/30)=121
    set("m2", "Bench Press", 80, 5, "2026-08-02T10:00:00Z"),
  ];
  const lifts = summarizeStrength(rows, "metric");
  assert.equal(lifts.length, 2);

  const squat = lifts.find((l) => l.movement === "Back Squat")!;
  assert.equal(squat.count, 2);
  assert.equal(squat.best, 121);
  assert.equal(squat.recent, 121);
  assert.deepEqual(
    squat.trend.map((t) => t.value),
    [116.7, 121],
  );
});

test("summarizeStrength converts weight to lb for imperial", () => {
  const rows = [set("m1", "Deadlift", 100, 10, "2026-08-01T10:00:00Z")]; // e1RM 133.3 kg
  const [lift] = summarizeStrength(rows, "imperial");
  // 133.3 kg -> lb (133.3 * 2.20462), rounded to 1dp.
  assert.equal(lift!.best, Math.round(133.3 * 2.20462 * 10) / 10);
});

test("summarizeStrength skips sets without a movement or estimate", () => {
  const rows: StrengthSetRow[] = [
    { movementId: null, movement: null, weightKg: 100, reps: 5, e1rmKg: null, completedAt: null },
    { movementId: "m1", movement: "Lunge", weightKg: 0, reps: 5, e1rmKg: null, completedAt: null },
    { movementId: "m2", movement: "Press", weightKg: 50, reps: 8, e1rmKg: null, completedAt: null },
  ];
  const lifts = summarizeStrength(rows, "metric");
  assert.equal(lifts.length, 1);
  assert.equal(lifts[0]!.movement, "Press");
});

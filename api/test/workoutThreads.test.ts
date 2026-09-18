import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isSameThread,
  jaccard,
  movementOverlap,
  normalizeMovementName,
  structureOverlap,
  threadName,
  workoutSignature,
} from "../src/services/workoutThreads.js";

function part(rounds: number | null, sets: Array<[string, number | null]>) {
  return {
    rounds,
    timeCapSeconds: null,
    sets: sets.map(([movement, reps]) => ({ movement, reps })),
  };
}

test("normalizeMovementName strips punctuation, case, and spacing", () => {
  assert.equal(normalizeMovementName("  Box-Jump-Ups! "), "boxjumpups");
  assert.equal(normalizeMovementName("Back Squat"), "back squat");
  assert.equal(normalizeMovementName(null), "");
});

test("signature ignores weight, distance, and time variables", () => {
  const day1 = [
    part(3, [
      ["Back Squat", 5],
      ["Box Jump", 10],
    ]),
  ];
  const day2 = [
    part(3, [
      ["back squat!", 5],
      ["Box Jump", 10],
    ]),
  ];
  assert.deepEqual(workoutSignature(day1), workoutSignature(day2));
});

test("same structure with different weights/times is the same thread", () => {
  const heavy = workoutSignature([part(3, [["Back Squat", 5]])]);
  const heavier = workoutSignature([part(3, [["back squat", 5]])]);
  assert.ok(isSameThread(heavy, heavier));
});

test("different movements are a different workout", () => {
  const squats = workoutSignature([part(3, [["Back Squat", 5]])]);
  const deadlifts = workoutSignature([part(3, [["Deadlift", 5]])]);
  assert.ok(!isSameThread(squats, deadlifts));
});

test("partially overlapping structure below threshold does not match", () => {
  const fran = workoutSignature([
    part(3, [
      ["Thruster", 21],
      ["Pull Ups", 12],
    ]),
  ]);
  const random = workoutSignature([
    part(3, [
      ["Thruster", 21],
      ["Row", 500],
    ]),
  ]);
  assert.ok(!isSameThread(fran, random));
});

test("identical signatures match with overlap 1", () => {
  const a = workoutSignature([
    part(5, [
      ["Pull Ups", 10],
      ["Push Ups", 15],
    ]),
  ]);
  const b = workoutSignature([
    part(5, [
      ["pull ups", 10],
      ["push ups", 15],
    ]),
  ]);
  assert.equal(movementOverlap(a, b), 1);
  assert.equal(structureOverlap(a, b), 1);
  assert.ok(isSameThread(a, b));
});

test("jaccard handles empty sets", () => {
  const empty = new Set<string>();
  const full = new Set(["a"]);
  assert.equal(jaccard(empty, empty), 1);
  assert.equal(jaccard(empty, full), 0);
  assert.equal(jaccard(full, full), 1);
});

test("threadName uses title when present, else top movements", () => {
  const sig = workoutSignature([
    part(3, [
      ["back squat", 5],
      ["box jump", 10],
    ]),
  ]);
  assert.equal(threadName("Friday WOD", sig), "Friday WOD");
  assert.equal(threadName(null, sig), "Back Squat, Box Jump");
  assert.equal(threadName("", []), "Workout");
});

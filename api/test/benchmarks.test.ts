import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeAttemptDelta,
  computeBenchmarkScore,
  nameEq,
  qualifierCandidates,
  scoringIsLowerBetter,
  summarizeAttempts,
} from "../src/services/benchmarks.js";
import type { ParsedPart, ParsedSet, ParsedWorkout } from "../src/services/parser.js";

function set(overrides: Partial<ParsedSet> = {}): ParsedSet {
  return {
    movement: "Back Squat",
    movementId: null,
    reps: null,
    weightKg: null,
    distanceM: null,
    durationSeconds: null,
    rounds: null,
    notes: null,
    ...overrides,
  };
}

function part(overrides: Partial<ParsedPart> = {}): ParsedPart {
  return {
    name: null,
    type: "strength",
    rounds: null,
    timeCapSeconds: null,
    durationSeconds: null,
    result: null,
    notes: null,
    sets: [],
    ...overrides,
  };
}

function workout(
  overrides: Partial<Pick<ParsedWorkout, "title" | "parts">> = {},
): Pick<ParsedWorkout, "title" | "parts"> {
  return { title: null, parts: [], ...overrides };
}

function attempts(points: Array<[string, number]>) {
  return points.map(([date, value]) => ({ date: new Date(`${date}T00:00:00Z`), value }));
}

// ---------------------------------------------------------------------------
// Fuzzy matching primitives
// ---------------------------------------------------------------------------

test("nameEq is case/whitespace/punctuation/plural tolerant", () => {
  assert.equal(nameEq("Back Squat", "back squats"), true);
  assert.equal(nameEq("Fran", "fran"), true);
  assert.equal(nameEq("Clean & Jerk", "clean  jerk"), true); // & collapses to a space
  assert.equal(nameEq("5K", "5 km"), false); // distance aliases live on the row, not nameEq
  assert.equal(nameEq("Fran", "Cindy"), false);
});

test("qualifierCandidates strips 1RM/max/test prefixes", () => {
  assert.deepEqual(qualifierCandidates("1RM Back Squat"), ["1rm back squat", "back squat"]);
  assert.deepEqual(qualifierCandidates("max Fran"), ["max fran", "fran"]);
  assert.deepEqual(qualifierCandidates("Fran"), ["fran"]);
});

test("scoringIsLowerBetter is true only for time", () => {
  assert.equal(scoringIsLowerBetter("time"), true);
  assert.equal(scoringIsLowerBetter("weight"), false);
  assert.equal(scoringIsLowerBetter("reps"), false);
  assert.equal(scoringIsLowerBetter("rounds"), false);
});

// ---------------------------------------------------------------------------
// Score extraction
// ---------------------------------------------------------------------------

test("computeBenchmarkScore reads duration seconds for time scoring", () => {
  const w = workout({ parts: [part({ durationSeconds: 272 })] });
  assert.equal(computeBenchmarkScore(w, "time"), 272);
});

test("computeBenchmarkScore parses an mm:ss result string for time", () => {
  const w = workout({ parts: [part({ result: "4:32" })] });
  assert.equal(computeBenchmarkScore(w, "time"), 272);
});

test("computeBenchmarkScore takes the max weight across all sets", () => {
  const w = workout({
    parts: [
      part({
        sets: [
          set({ movement: "Back Squat", weightKg: 100 }),
          set({ movement: "Back Squat", weightKg: 140 }),
        ],
      }),
    ],
  });
  assert.equal(computeBenchmarkScore(w, "weight"), 140);
});

test("computeBenchmarkScore returns null when nothing scorable exists", () => {
  assert.equal(computeBenchmarkScore(workout(), "weight"), null);
  assert.equal(computeBenchmarkScore(workout(), "time"), null);
});

// ---------------------------------------------------------------------------
// Delta (both directions)
// ---------------------------------------------------------------------------

test("computeAttemptDelta improves in the right direction per scoring type", () => {
  // Lower is better (time): 300s -> 280s is a +20s improvement.
  assert.equal(computeAttemptDelta("time", 300, 280), 20);
  // Higher is better (weight): 100kg -> 110kg is a +10kg improvement.
  assert.equal(computeAttemptDelta("weight", 100, 110), 10);
  // Regression is negative in both directions.
  assert.equal(computeAttemptDelta("time", 280, 300), -20);
  assert.equal(computeAttemptDelta("weight", 110, 100), -10);
});

// ---------------------------------------------------------------------------
// Summary aggregation
// ---------------------------------------------------------------------------

test("summarizeAttempts picks the best and most-recent for time (lower best)", () => {
  const s = summarizeAttempts(
    "time",
    attempts([
      ["2026-01-01", 300],
      ["2026-02-01", 280],
      ["2026-03-01", 290],
    ]),
  );
  assert.equal(s.count, 3);
  assert.equal(s.best, 280);
  assert.equal(s.recent, 290); // chronological last attempt
});

test("summarizeAttempts picks the best and most-recent for weight (higher best)", () => {
  const s = summarizeAttempts(
    "weight",
    attempts([
      ["2026-01-01", 100],
      ["2026-02-01", 140],
      ["2026-03-01", 120],
    ]),
  );
  assert.equal(s.count, 3);
  assert.equal(s.best, 140);
  assert.equal(s.recent, 120);
});

test("summarizeAttempts handles an empty list", () => {
  const s = summarizeAttempts("time", []);
  assert.deepEqual(s, { best: null, recent: null, count: 0 });
});

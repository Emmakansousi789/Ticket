import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildNoteCandidates,
  buildWorkoutCandidates,
  evaluateGoal,
  goalDistanceMeters,
  isAchieved,
  isLowerBetter,
  namesMatch,
  parseTimeToSeconds,
  toGoalUnit,
  type GoalCandidate,
} from "../src/services/goals.js";
import type { ParsedNote, ParsedWorkout } from "../src/services/parser.js";

function workout(overrides: Partial<ParsedWorkout> = {}): ParsedWorkout {
  return {
    entryType: "workout",
    entryDate: "2026-08-12",
    title: null,
    notes: null,
    parts: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Matching primitives
// ---------------------------------------------------------------------------

test("namesMatch is case/plural-insensitive", () => {
  assert.equal(namesMatch("Back Squat", "back squats"), true);
  assert.equal(namesMatch("Deadlift", "Deadlifts"), true);
  assert.equal(namesMatch("Fran", "fran"), true);
  assert.equal(namesMatch("Fran", "Cindy"), false);
});

test("parseTimeToSeconds handles mm:ss and plain seconds", () => {
  assert.equal(parseTimeToSeconds("4:32"), 272);
  assert.equal(parseTimeToSeconds("12:04.5"), 724);
  assert.equal(parseTimeToSeconds("272"), 272);
  assert.equal(parseTimeToSeconds("fast"), null);
});

test("goalDistanceMeters parses race names", () => {
  assert.equal(goalDistanceMeters("5K"), 5000);
  assert.equal(goalDistanceMeters("5 km"), 5000);
  assert.equal(goalDistanceMeters("10k run"), 10000);
  assert.equal(goalDistanceMeters("1 mile"), 1609.34);
  assert.equal(goalDistanceMeters("Fran"), null);
});

test("toGoalUnit converts kg <-> lb and passes through other units", () => {
  assert.ok(Math.abs(toGoalUnit(100, "kg", "lb") - 220.462) < 0.01);
  assert.ok(Math.abs(toGoalUnit(220, "lb", "kg") - 99.79) < 0.01);
  assert.equal(toGoalUnit(100, "kg", "kg"), 100);
  assert.equal(toGoalUnit(272, "sec", "mm:ss"), 272);
});

test("isLowerBetter only for time-based goals", () => {
  assert.equal(isLowerBetter({ type: "lift", targetUnit: "kg" }), false);
  assert.equal(isLowerBetter({ type: "benchmark_wod", targetUnit: "mm:ss" }), true);
  assert.equal(isLowerBetter({ type: "race_time", targetUnit: "mm:ss" }), true);
});

// ---------------------------------------------------------------------------
// Candidate builders
// ---------------------------------------------------------------------------

test("single-part benchmark workout emits a title time candidate", () => {
  const w = workout({
    title: "Fran",
    parts: [
      {
        name: null,
        type: "for_time",
        result: "4:32",
        rounds: null,
        timeCapSeconds: null,
        durationSeconds: null,
        notes: null,
        sets: [
          {
            movement: "Thrusters",
            reps: 21,
            weightKg: 43,
            distanceM: null,
            durationSeconds: null,
            rounds: null,
            notes: null,
            movementId: null,
          },
        ],
      },
    ],
  });
  const candidates = buildWorkoutCandidates(w);
  const names = candidates.map((c) => `${c.kind}:${c.metric}:${c.name}:${c.value}`);
  assert.ok(names.includes("title:time:Fran:272"));
  assert.ok(names.includes("movement:weight:Thrusters:43"));
  assert.ok(names.includes("movement:reps:Thrusters:21"));
});

test("multi-part workout does not fake a title time candidate", () => {
  const w = workout({
    title: "Fran",
    parts: [
      {
        name: null,
        type: "for_time",
        result: "4:32",
        rounds: null,
        timeCapSeconds: null,
        durationSeconds: null,
        notes: null,
        sets: [
          {
            movement: "Thrusters",
            reps: 21,
            weightKg: 43,
            distanceM: null,
            durationSeconds: null,
            rounds: null,
            notes: null,
            movementId: null,
          },
        ],
      },
      {
        name: null,
        type: "other",
        result: null,
        rounds: null,
        timeCapSeconds: null,
        durationSeconds: 1254,
        notes: null,
        sets: [
          {
            movement: "Running",
            reps: null,
            weightKg: null,
            distanceM: 5000,
            durationSeconds: 1254,
            rounds: null,
            notes: null,
            movementId: null,
          },
        ],
      },
    ],
  });
  const candidates = buildWorkoutCandidates(w);
  assert.equal(
    candidates.some((c) => c.kind === "title" && c.name === "Fran"),
    false,
  );
  assert.ok(
    candidates.some(
      (c) =>
        c.kind === "movement" &&
        c.name === "Running" &&
        c.metric === "time" &&
        c.distanceM === 5000,
    ),
  );
});

test("buildNoteCandidates extracts body metrics from notes", () => {
  const note: ParsedNote = {
    entryType: "note",
    entryDate: "2026-08-12",
    text: "Weigh-in: 78.4kg, feeling good",
  };
  const candidates = buildNoteCandidates(note);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0]!.kind, "note");
  assert.equal(candidates[0]!.value, 78.4);
  assert.equal(candidates[0]!.unit, "kg");
});

// ---------------------------------------------------------------------------
// Auto-linking + achieved transitions
// ---------------------------------------------------------------------------

const baseGoal = {
  id: "g1",
  type: "lift" as const,
  name: "Back Squat",
  targetUnit: "kg",
  targetValue: 140,
  currentValue: 120,
};

const cand = (over: Partial<GoalCandidate>): GoalCandidate => ({
  kind: "movement",
  name: "Back Squats",
  metric: "weight",
  value: 130,
  unit: "kg",
  achievedAt: new Date(),
  ...over,
});

test("auto-links a matching lift log and updates toward the target", () => {
  const update = evaluateGoal(baseGoal, [cand({ value: 130 })]);
  assert.ok(update);
  assert.equal(update!.newValue, 130);
  assert.equal(update!.achieved, false); // 130 < 140 target
});

test("unrelated logs do not touch the goal", () => {
  const update = evaluateGoal(baseGoal, [cand({ name: "Deadlifts", value: 200 })]);
  assert.equal(update, null);
});

test("regressions do not overwrite a better current value (higher is better)", () => {
  const update = evaluateGoal({ ...baseGoal, currentValue: 135 }, [cand({ value: 130 })]);
  assert.equal(update, null);
});

test("lift goal achieved when value meets target (higher is better)", () => {
  const update = evaluateGoal(baseGoal, [cand({ value: 145 })]);
  assert.ok(update);
  assert.equal(update!.achieved, true);
});

test("benchmark WOD goal achieved when time beats target (lower is better)", () => {
  const goal = {
    id: "g2",
    type: "benchmark_wod" as const,
    name: "Fran",
    targetUnit: "mm:ss",
    targetValue: 300, // 5:00
    currentValue: 320,
  };
  const faster = evaluateGoal(goal, [
    cand({ kind: "title", name: "Fran", metric: "time", value: 290, unit: "sec" }),
  ]);
  assert.ok(faster);
  assert.equal(faster!.achieved, true);

  // Still slower than the target: improves but does not achieve.
  const notYet = evaluateGoal({ ...goal, currentValue: 340 }, [
    cand({ kind: "title", name: "Fran", metric: "time", value: 330, unit: "sec" }),
  ]);
  assert.ok(notYet);
  assert.equal(notYet!.achieved, false);
});

test("race_time goal matches a distance set and is lower-is-better", () => {
  const goal = {
    id: "g3",
    type: "race_time" as const,
    name: "5K",
    targetUnit: "mm:ss",
    targetValue: 1500, // 25:00
    currentValue: 1560,
  };
  const update = evaluateGoal(goal, [
    cand({
      kind: "movement",
      name: "Running",
      metric: "time",
      value: 1495,
      unit: "sec",
      distanceM: 5000,
    }),
  ]);
  assert.ok(update);
  assert.equal(update!.newValue, 1495);
  assert.equal(update!.achieved, true);
});

test("body_comp goal updates from a weigh-in note and converts lb -> kg", () => {
  const goal = {
    id: "g4",
    type: "body_comp" as const,
    name: "Body weight",
    targetUnit: "kg",
    targetValue: 90,
    currentValue: 95,
  };
  const candidates: GoalCandidate[] = [
    {
      kind: "note",
      name: "body",
      metric: "weight",
      value: 176,
      unit: "lb",
      achievedAt: new Date(),
    },
  ];
  const update = evaluateGoal(goal, candidates);
  assert.ok(update);
  assert.ok(Math.abs(update!.newValue - 79.83) < 0.1); // 176 lb ≈ 79.8 kg
  assert.equal(update!.achieved, false); // 79.8 < 90 target
});

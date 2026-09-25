import assert from "node:assert/strict";
import { test } from "node:test";
import type { ParsedEntry, WorkoutPart, WorkoutSet } from "../api/types";
import { describeLoggedEntry, firstSetLine, formatSetLine } from "./logSummary";

function set(over: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    movement: "Back squat",
    movementId: null,
    reps: 5,
    weightKg: 100,
    distanceM: null,
    durationSeconds: null,
    rounds: null,
    notes: null,
    ...over,
  };
}

function part(sets: WorkoutSet[]): WorkoutPart {
  return {
    name: null,
    type: "strength",
    rounds: null,
    timeCapSeconds: null,
    durationSeconds: null,
    result: null,
    notes: null,
    sets,
  };
}

function workout(parts: WorkoutPart[], title: string | null = "Strength"): ParsedEntry {
  return { entryType: "workout", entryDate: "2026-09-24", title, notes: null, parts };
}

test("formats weight and reps in lb by default", () => {
  assert.equal(formatSetLine(set()), "Back squat · 5×220 lb");
});

test("converts to lb for imperial users", () => {
  assert.equal(formatSetLine(set({ weightKg: 101.8 }), "imperial"), "Back squat · 5×224 lb");
});

test("handles reps-only and weight-only sets", () => {
  assert.equal(formatSetLine(set({ weightKg: null, reps: 20 })), "Back squat · 20 reps");
  assert.equal(formatSetLine(set({ weightKg: 60, reps: null }), "metric"), "Back squat · 60 kg");
  assert.equal(formatSetLine(set({ weightKg: null, reps: null })), "Back squat");
});

test("firstSetLine finds the first real set across parts", () => {
  const entry = workout([
    part([set({ movement: "", weightKg: null, reps: null })]),
    part([set({ movement: "Clean", reps: 3, weightKg: 60 })]),
  ]);
  assert.equal(firstSetLine(entry, "metric"), "Clean · 3×60 kg");
});

test("describeLoggedEntry labels every entry type", () => {
  assert.equal(
    describeLoggedEntry(workout([part([set()])]), "metric"),
    "Logged Back squat · 5×100 kg",
  );
  assert.equal(
    describeLoggedEntry(workout([part([set({ weightKg: null, reps: null })])], "Empty-ish")),
    "Logged Back squat",
  );
  assert.equal(describeLoggedEntry(workout([part([])], "Warm-up flow")), "Logged Warm-up flow");
  const macros: ParsedEntry = {
    entryType: "macros",
    entryDate: "2026-09-24",
    mealName: "Lunch",
    calories: 640,
    proteinG: 52,
    carbsG: 61,
    fatG: 14,
    notes: null,
  };
  assert.equal(describeLoggedEntry(macros), "Logged macros");
  const note: ParsedEntry = { entryType: "note", entryDate: "2026-09-24", text: "slept well" };
  assert.equal(describeLoggedEntry(note), "Logged note");
});

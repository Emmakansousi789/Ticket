import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_RELEVANT_DATA_MESSAGE, selectRelevantQueryContext } from "../src/services/gemini.js";

const context = JSON.stringify({
  units: { weight: "kg", distance: "m" },
  prs: [{ movement: "Back Squat", value: 140 }],
  workouts: [{ title: "Fran", completedAt: "2026-08-18" }],
  macros: [{ calories: 2500, proteinG: 180 }],
  health: [
    { type: "sleep", data: { hours: 7.5 } },
    { type: "recovery", data: { hrvMs: 68, readiness: 82 } },
  ],
});

test("sleep questions receive only sleep context", () => {
  const result = selectRelevantQueryContext("How's my sleep this week?", context, {
    prs: 1,
    workouts: 1,
    macros: 1,
    health: 2,
    total: 5,
  });
  assert.equal(result.scope, "sleep");
  assert.equal(result.relevant, true);
  assert.deepEqual(JSON.parse(result.context), {
    units: { weight: "kg", distance: "m" },
    health: [{ type: "sleep", data: { hours: 7.5 } }],
  });
});

test("a sleep question does not use unrelated HRV data", () => {
  const hrvOnlyContext = JSON.stringify({
    units: { weight: "kg", distance: "m" },
    health: [{ type: "recovery", data: { hrvMs: 68, readiness: 82 } }],
  });
  const result = selectRelevantQueryContext("How's my sleep this week?", hrvOnlyContext, {
    prs: 0,
    workouts: 0,
    macros: 0,
    health: 1,
    total: 1,
  });
  assert.equal(result.relevant, false);
  assert.equal(result.context, "");
  assert.equal(
    NO_RELEVANT_DATA_MESSAGE,
    "No relevant data found in your history for that question.",
  );
});

test("HRV questions scope to recovery context", () => {
  const result = selectRelevantQueryContext("How is my HRV trending?", context, {
    prs: 1,
    workouts: 1,
    macros: 1,
    health: 2,
    total: 5,
  });
  assert.equal(result.scope, "hrv");
  assert.equal(result.relevant, true);
  assert.deepEqual(JSON.parse(result.context).health, [
    { type: "recovery", data: { hrvMs: 68, readiness: 82 } },
  ]);
});

test("PR questions scope to training history instead of macros or health", () => {
  const result = selectRelevantQueryContext("What's my PR on back squat?", context, {
    prs: 1,
    workouts: 1,
    macros: 1,
    health: 2,
    total: 5,
  });
  assert.equal(result.scope, "training");
  assert.deepEqual(JSON.parse(result.context), {
    units: { weight: "kg", distance: "m" },
    prs: [{ movement: "Back Squat", value: 140 }],
    workouts: [{ title: "Fran", completedAt: "2026-08-18" }],
  });
});

test("unknown broad fitness questions retain all history when data exists", () => {
  const result = selectRelevantQueryContext("How am I doing lately?", context, {
    prs: 1,
    workouts: 1,
    macros: 1,
    health: 2,
    total: 5,
  });
  assert.equal(result.scope, "all");
  assert.equal(result.relevant, true);
  assert.equal(result.context, context);
});

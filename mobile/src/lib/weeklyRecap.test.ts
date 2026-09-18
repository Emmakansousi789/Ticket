import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pr, TimelineEntry } from "../api/types";
import { buildWeeklyRecap, weekStartOf } from "./weeklyRecap";

function entry(id: string, entryDate: string, entryType: string): TimelineEntry {
  return {
    id,
    entryDate,
    entryType: entryType as TimelineEntry["entryType"],
    source: "ai_chat",
    confidence: null,
    payload: {},
  };
}

const pr = (achievedAt: string): Pr => ({
  id: achievedAt,
  movement: "Back squat",
  metric: "weight",
  value: 225,
  unit: "lb",
  achievedAt,
});

test("weekStartOf returns the Monday", () => {
  // 2026-09-18 is a Friday → week started Monday 2026-09-14
  assert.equal(weekStartOf(new Date("2026-09-18T12:00:00Z")), "2026-09-14");
  // Sunday rolls back to the prior Monday
  assert.equal(weekStartOf(new Date("2026-09-13T12:00:00Z")), "2026-09-07");
});

test("buildWeeklyRecap counts workouts, days, and this week's PRs", () => {
  const now = new Date("2026-09-18T12:00:00Z");
  const entries = [
    entry("1", "2026-09-18", "workout"),
    entry("2", "2026-09-18", "macros"),
    entry("3", "2026-09-16", "workout"),
    entry("4", "2026-09-01", "workout"), // last month — excluded
  ];
  const recap = buildWeeklyRecap(
    entries,
    [pr("2026-09-16T10:00:00Z"), pr("2026-08-01T10:00:00Z")],
    now,
  );
  assert.equal(recap.weekStart, "2026-09-14");
  assert.equal(recap.workouts, 2);
  assert.equal(recap.activeDays, 2);
  assert.equal(recap.prs.length, 1);
  assert.equal(recap.empty, false);
});

test("buildWeeklyRecap flags an empty week", () => {
  const now = new Date("2026-09-18T12:00:00Z");
  const recap = buildWeeklyRecap([entry("1", "2026-08-20", "workout")], [], now);
  assert.equal(recap.empty, true);
  assert.equal(recap.workouts, 0);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import type { BenchmarkSummary, Goal, Pr } from "../api/types";
import type { VitalitySummary } from "../vitality/types";
import { selectStatsView, type FilterTab } from "./statsFilter";

const benchmark = (category: BenchmarkSummary["category"]): BenchmarkSummary =>
  ({ id: category, name: category, category }) as BenchmarkSummary;

const goal = (type: Goal["type"]): Goal => ({ id: type, type }) as Goal;
const pr = (metric: Pr["metric"]): Pr => ({ id: metric, metric }) as Pr;
const vitals = (category: string): VitalitySummary => ({ category }) as VitalitySummary;

const input = {
  benchmarks: [benchmark("lift"), benchmark("girl_wod"), benchmark("race")],
  prs: [pr("weight"), pr("time")],
  goals: [goal("lift"), goal("benchmark_wod"), goal("body_comp")],
  progressions: [{ id: "p" }] as never,
  workouts: [{ id: "w" }] as never,
  vitality: [vitals("sleep"), vitals("hrv")],
  pinnedVitality: ["sleep", "hrv"] as never,
  hiddenVitality: [] as never,
};

const view = (tab: FilterTab) => selectStatsView({ ...input, tab });

test("the all tab shows everything", () => {
  const all = view("all");
  assert.equal(all.benchmarks.length, 3);
  assert.equal(all.prs.length, 2);
  assert.equal(all.goals.length, 3);
  assert.equal(all.showProgressions, true);
  assert.equal(all.showWorkouts, true);
  assert.equal(all.showTimeline, true);
  assert.equal(all.showVitality, true);
});

test("lifts keeps weight PRs and lift goals away from WODs", () => {
  const lifts = view("lifts");
  assert.deepEqual(
    lifts.benchmarks.map((b) => b.category),
    ["lift"],
  );
  assert.deepEqual(
    lifts.prs.map((p) => p.metric),
    ["weight"],
  );
  assert.deepEqual(
    lifts.goals.map((g) => g.type),
    ["lift"],
  );
  assert.equal(lifts.showProgressions, true);
  assert.equal(lifts.showWorkouts, false);
  assert.equal(lifts.showTimeline, false);
});

test("wods keeps timed PRs and time-based goals, never weight", () => {
  const wods = view("wods");
  assert.deepEqual(
    wods.benchmarks.map((b) => b.category),
    ["girl_wod", "race"],
  );
  assert.deepEqual(
    wods.prs.map((p) => p.metric),
    ["time"],
  );
  assert.deepEqual(
    wods.goals.map((g) => g.type),
    ["benchmark_wod"],
  );
  assert.equal(wods.showWorkouts, true);
  assert.equal(wods.showProgressions, false);
});

test("the vitality tab hides training data entirely", () => {
  const vitality = view("vitality");
  assert.equal(vitality.benchmarks.length, 0);
  assert.equal(vitality.prs.length, 0);
  assert.equal(vitality.goals.length, 0);
  assert.equal(vitality.vitality.length, 2);
  assert.equal(vitality.showVitality, true);
  assert.equal(vitality.showTimeline, false);
});

test("a hidden vitality category is not rendered", () => {
  const hidden = selectStatsView({ ...input, tab: "vitality", hiddenVitality: ["sleep"] });
  assert.deepEqual(
    hidden.vitality.map((v) => v.category),
    ["hrv"],
  );
});

test("an unpinned vitality category is not rendered even if it has data", () => {
  // Both conditions are required: a card the user never turned on must stay
  // away, otherwise a newly added source appears on everyone's screen.
  const unpinned = selectStatsView({ ...input, tab: "vitality", pinnedVitality: ["sleep"] });
  assert.deepEqual(
    unpinned.vitality.map((v) => v.category),
    ["sleep"],
  );
});

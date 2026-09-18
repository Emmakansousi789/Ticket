import assert from "node:assert/strict";
import { test } from "node:test";
import { categorizeLogInput, detectMood } from "./structuredParse";

test("detects a positive mood statement", () => {
  const mood = detectMood("Felt great today, energy was high");
  assert.ok(mood);
  assert.equal(mood.score, 8);
  assert.equal(mood.label, "Great");
});

test("detects exhaustion and fired-up moods", () => {
  assert.equal(detectMood("I'm exhausted today")?.score, 2);
  assert.equal(detectMood("feeling fired up for this week")?.score, 9);
});

test("no mood entry for workout text without feeling language", () => {
  assert.equal(detectMood("good deep squats 5x5"), null);
  assert.equal(detectMood(""), null);
  assert.equal(detectMood(null), null);
});

test("parses a weighted set with a movement", () => {
  const out = categorizeLogInput("Back squat 100kg x 5");
  assert.equal(out.sets.length, 1);
  assert.equal(out.sets[0]!.movement, "Back squat");
  assert.equal(out.sets[0]!.weight, 100);
  assert.equal(out.sets[0]!.weightUnit, "kg");
  assert.equal(out.sets[0]!.reps, 5);
});

test("parses imperial sets", () => {
  const out = categorizeLogInput("Bench 225 lb x 5");
  assert.equal(out.sets[0]!.weight, 225);
  assert.equal(out.sets[0]!.weightUnit, "lb");
  assert.equal(out.sets[0]!.reps, 5);
});

test("parses a food entry with macros", () => {
  const out = categorizeLogInput("Chicken bowl 640 cal 52g protein 61g carbs 14g fat");
  assert.equal(out.foods.length, 1);
  assert.equal(out.foods[0]!.calories, 640);
  assert.equal(out.foods[0]!.proteinG, 52);
  assert.equal(out.foods[0]!.carbsG, 61);
  assert.equal(out.foods[0]!.fatG, 14);
});

test("parses supplements with dose", () => {
  const out = categorizeLogInput("Took 5g creatine and 2 scoops protein powder");
  const names = out.supplements.map((s) => s.name);
  assert.ok(names.includes("creatine"));
  assert.ok(names.includes("protein powder"));
  const creatine = out.supplements.find((s) => s.name === "creatine");
  assert.equal(creatine?.dose, "5g");
});

test("parses body weight and body fat", () => {
  const out = categorizeLogInput("Morning weigh-in 82.4 kg, body fat 12.5%");
  const metrics = out.bodyMetrics.map((m) => m.metric);
  assert.ok(metrics.includes("weight"));
  assert.ok(metrics.includes("body_fat"));
  const weight = out.bodyMetrics.find((m) => m.metric === "weight");
  assert.equal(weight?.value, 82.4);
  assert.equal(weight?.unit, "kg");
});

test("returns empty arrays for empty input", () => {
  const out = categorizeLogInput("   ");
  assert.deepEqual(out, { foods: [], sets: [], supplements: [], bodyMetrics: [] });
});

test("multi-line input collects distinct categories", () => {
  const out = categorizeLogInput("Deadlift 180kg x 3\nLunch 700 cal 40g protein\n5g creatine");
  assert.equal(out.sets.length, 1);
  assert.equal(out.foods.length, 1);
  assert.equal(out.supplements.length, 1);
});

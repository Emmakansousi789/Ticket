import assert from "node:assert/strict";
import { test } from "node:test";
import { categorizeLogInput, detectMood } from "../src/services/structuredParse.js";

test("detectMood: positive statement maps onto the keyword scale", () => {
  const mood = detectMood("Felt great today, energy was high");
  assert.ok(mood);
  assert.equal(mood.score, 8);
  assert.equal(mood.label, "Great");
});

test("detectMood: low-energy statements score on the flat/exhausted end", () => {
  assert.equal(detectMood("I'm exhausted today")?.score, 2);
  assert.equal(detectMood("feeling a bit tired and sore")?.score, 3);
});

test("detectMood: ignores workout text without feeling language", () => {
  assert.equal(detectMood("good deep squats 5x5"), null);
  assert.equal(detectMood(""), null);
  assert.equal(detectMood(null), null);
});

test("empty and blank input produce empty arrays", () => {
  assert.deepEqual(categorizeLogInput(null), {
    foods: [],
    sets: [],
    supplements: [],
    bodyMetrics: [],
  });
  assert.deepEqual(categorizeLogInput("   "), {
    foods: [],
    sets: [],
    supplements: [],
    bodyMetrics: [],
  });
});

test("parses a loaded set with weight and reps", () => {
  const { sets } = categorizeLogInput("back squat 100kg x 5");
  assert.equal(sets.length, 1);
  assert.equal(sets[0]!.movement, "back squat");
  assert.equal(sets[0]!.weight, 100);
  assert.equal(sets[0]!.weightUnit, "kg");
  assert.equal(sets[0]!.reps, 5);
});

test("parses multiple sets on one line with per-set movement", () => {
  const { sets } = categorizeLogInput("bench press 225x5 and deadlift 315 lb x 5");
  assert.equal(sets.length, 2);
  assert.equal(sets[0]!.movement, "bench press");
  assert.equal(sets[0]!.weight, 225);
  assert.equal(sets[0]!.weightUnit, null); // no unit token -> null
  assert.equal(sets[0]!.reps, 5);
  assert.equal(sets[1]!.movement, "deadlift");
  assert.equal(sets[1]!.weight, 315);
  assert.equal(sets[1]!.weightUnit, "lb");
  assert.equal(sets[1]!.reps, 5);
});

test("parses body weight and body-fat metrics", () => {
  const { bodyMetrics } = categorizeLogInput("weigh-in 78.4 kg, body fat 12.5%");
  assert.equal(bodyMetrics.length, 2);
  const weight = bodyMetrics.find((m) => m.metric === "weight")!;
  const bf = bodyMetrics.find((m) => m.metric === "body_fat")!;
  assert.equal(weight.value, 78.4);
  assert.equal(weight.unit, "kg");
  assert.equal(bf.value, 12.5);
  assert.equal(bf.unit, "%");
});

test("parses imperial body weight", () => {
  const { bodyMetrics } = categorizeLogInput("172 lb this morning");
  assert.equal(bodyMetrics[0]!.metric, "weight");
  assert.equal(bodyMetrics[0]!.value, 172);
  assert.equal(bodyMetrics[0]!.unit, "lb");
});

test("detects supplements, pairing each with its nearest dose", () => {
  const { supplements } = categorizeLogInput("took 5g creatine and 2 scoops whey");
  assert.equal(supplements.length, 2);
  const creatine = supplements.find((s) => s.name === "creatine")!;
  const whey = supplements.find((s) => s.name === "whey")!;
  assert.equal(creatine.dose, "5g");
  assert.equal(whey.dose, "2 scoops");
});

test("parses a food with calories and macros", () => {
  const { foods } = categorizeLogInput("chicken rice bowl 650 cal 40g protein 60g carbs 12g fat");
  assert.equal(foods.length, 1);
  assert.equal(foods[0]!.name, "chicken rice bowl");
  assert.equal(foods[0]!.calories, 650);
  assert.equal(foods[0]!.proteinG, 40);
  assert.equal(foods[0]!.carbsG, 60);
  assert.equal(foods[0]!.fatG, 12);
});

test("does not treat a loaded set line as a food", () => {
  const { foods, sets } = categorizeLogInput("squat 100kg x 5 for 3 sets");
  assert.equal(sets.length, 1);
  assert.equal(foods.length, 0);
});

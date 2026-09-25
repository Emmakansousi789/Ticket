import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStrengthLine } from "./strengthFastPath";

const LB = 0.453_592;

function expectStrength(text: string, pref: "metric" | "imperial" = "imperial") {
  const r = parseStrengthLine(text, pref);
  assert.ok(r, `expected a fast-path parse for: ${text}`);
  const part = r.entry.parts[0]!;
  return {
    movement: part.sets[0]!.movement,
    sets: part.sets.length,
    reps: part.sets[0]!.reps,
    weightKg: part.sets[0]!.weightKg!,
    notes: part.sets[0]!.notes,
    mentionsPr: r.mentionsPr,
    confidence: r.confidence,
  };
}

test("'New back squat PR 6x3 130lbs' parses with the PR captured", () => {
  const r = expectStrength("New back squat PR 6x3 130lbs");
  assert.equal(r.movement, "Back squat");
  assert.equal(r.sets, 6);
  assert.equal(r.reps, 3);
  assert.ok(Math.abs(r.weightKg - 130 * LB) < 0.001);
  assert.equal(r.mentionsPr, true);
  assert.equal(r.notes, "PR");
});

test("'PR'd my back squat 6x3 130lbs' parses with the PR captured", () => {
  const r = expectStrength("PR'd my back squat 6x3 130lbs");
  assert.equal(r.movement, "Back squat");
  assert.equal(r.sets, 6);
  assert.equal(r.reps, 3);
  assert.equal(r.mentionsPr, true);
});

test("'Hit a new PR on back squat, 6x3 at 130lbs' parses with the PR captured", () => {
  const r = expectStrength("Hit a new PR on back squat, 6x3 at 130lbs");
  assert.equal(r.movement, "Back squat");
  assert.equal(r.sets, 6);
  assert.equal(r.reps, 3);
  assert.equal(r.mentionsPr, true);
});

test("'Back squat 6x3 130lbs — new PR' parses with the PR captured", () => {
  const r = expectStrength("Back squat 6x3 130lbs — new PR");
  assert.equal(r.movement, "Back squat");
  assert.equal(r.sets, 6);
  assert.equal(r.reps, 3);
  assert.equal(r.mentionsPr, true);
});

test("control case 'Back squat 6x3 130lbs' parses without a PR flag", () => {
  const r = expectStrength("Back squat 6x3 130lbs");
  assert.equal(r.movement, "Back squat");
  assert.equal(r.sets, 6);
  assert.equal(r.reps, 3);
  assert.ok(Math.abs(r.weightKg - 130 * LB) < 0.001);
  assert.equal(r.mentionsPr, false);
  assert.equal(r.notes, null);
  assert.ok(r.confidence >= 0.9, "deterministic parse should be high confidence");
});

test("explicit kg and metric-preference bare weights are handled", () => {
  const kg = expectStrength("Back squat 5x5 100kg", "metric");
  assert.equal(kg.weightKg, 100);
  const bare = expectStrength("Back squat 5x5 225", "imperial");
  assert.ok(Math.abs(bare.weightKg - 225 * LB) < 0.001);
});

test("complex inputs defer to the model (fast path returns null)", () => {
  // dates, metcon, macros, multiple movements, and prose-only input
  assert.equal(parseStrengthLine("Back squat 6x3 130lbs yesterday", "imperial"), null);
  assert.equal(parseStrengthLine("Fran 3 rounds", "imperial"), null);
  assert.equal(parseStrengthLine("Ate chicken and rice, 640 cal", "imperial"), null);
  assert.equal(parseStrengthLine("Deadlift 5x5 225 then row 3x10 185", "imperial"), null);
  assert.equal(parseStrengthLine("Felt great today, energy was high", "imperial"), null);
  assert.equal(parseStrengthLine("", "imperial"), null);
});

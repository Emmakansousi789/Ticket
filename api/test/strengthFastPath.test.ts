import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStrengthLine } from "../src/services/strengthFastPath.js";

const LB = 0.453_592;

function expectStrength(text: string, pref: "metric" | "imperial" = "imperial") {
  const r = parseStrengthLine(text, pref);
  assert.ok(r, `expected a fast-path parse for: ${text}`);
  const set = r.entry.parts[0]!.sets[0]!;
  return {
    movement: set.movement,
    sets: r.entry.parts[0]!.sets.length,
    reps: set.reps,
    weightKg: set.weightKg!,
    notes: set.notes,
    mentionsPr: r.mentionsPr,
  };
}

test("all four PR-mention variants parse to the same back-squat set", () => {
  const cases = [
    "New back squat PR 6x3 130lbs",
    "PR'd my back squat 6x3 130lbs",
    "Hit a new PR on back squat, 6x3 at 130lbs",
    "Back squat 6x3 130lbs — new PR",
  ];
  for (const text of cases) {
    const r = expectStrength(text);
    assert.equal(r.movement, "Back squat", text);
    assert.equal(r.sets, 6, text);
    assert.equal(r.reps, 3, text);
    assert.ok(Math.abs(r.weightKg - 130 * LB) < 0.001, text);
    assert.equal(r.mentionsPr, true, text);
    assert.equal(r.notes, "PR", text);
  }
});

test("the control case parses identically but is NOT PR-flagged", () => {
  const r = expectStrength("Back squat 6x3 130lbs");
  assert.equal(r.movement, "Back squat");
  assert.equal(r.sets, 6);
  assert.equal(r.reps, 3);
  assert.ok(Math.abs(r.weightKg - 130 * LB) < 0.001);
  assert.equal(r.mentionsPr, false);
  assert.equal(r.notes, null);
});

test("explicit kg and bare weights respect the unit preference", () => {
  assert.equal(expectStrength("Back squat 5x5 100kg", "metric").weightKg, 100);
  assert.ok(Math.abs(expectStrength("Back squat 5x5 225", "imperial").weightKg - 225 * LB) < 0.001);
  assert.equal(expectStrength("Back squat 5x5 100", "metric").weightKg, 100);
});

test("entries get today's date and a named-lift benchmark hint", () => {
  const r = parseStrengthLine("Back squat 6x3 130lbs", "imperial", "America/Los_Angeles");
  assert.ok(r);
  assert.match(r.entry.entryDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(r.entry.benchmarkName, "Back squat");
  assert.equal(r.entry.parts[0]!.type, "strength");
});

test("complex inputs defer to the AI parser", () => {
  assert.equal(parseStrengthLine("Back squat 6x3 130lbs yesterday", "imperial"), null);
  assert.equal(parseStrengthLine("Fran 3 rounds", "imperial"), null);
  assert.equal(parseStrengthLine("Ate chicken and rice, 640 cal", "imperial"), null);
  assert.equal(parseStrengthLine("Deadlift 5x5 225 then row 3x10 185", "imperial"), null);
  assert.equal(parseStrengthLine("Felt great today, energy was high", "imperial"), null);
  assert.equal(parseStrengthLine("", "imperial"), null);
});

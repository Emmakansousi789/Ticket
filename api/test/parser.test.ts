import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeParsed } from "../src/services/parser.js";

const resolver = (name: string) =>
  ["clean", "back squat", "box jumps"].includes(name.toLowerCase()) ? { id: `mov-${name}` } : null;

test("normalizes a multi-part workout", () => {
  const result = normalizeParsed(
    {
      entry_type: "workout",
      entry_date: "2026-08-12",
      confidence: 0.95,
      needs_confirmation: false,
      title: "Ticket",
      parts: [
        {
          name: "Part A",
          type: "strength",
          sets: [{ movement: "back squat", reps: 5, weight_kg: 100 }],
        },
        {
          name: "Part B",
          type: "for_time",
          result: "4:32",
          sets: [{ movement: "clean", reps: 30, weight_kg: 60 }],
        },
      ],
    },
    resolver,
  );
  assert.equal(result.status, "ok");
  if (result.status !== "ok") return;
  assert.equal(result.entry.entryType, "workout");
  if (result.entry.entryType === "workout") {
    assert.equal(result.entry.parts.length, 2);
    assert.equal(result.entry.parts[0]!.sets[0]!.movementId, "mov-back squat");
    assert.equal(result.entry.entryDate, "2026-08-12");
  }
});

test("backdating to 'yesterday' is preserved, not defaulted to today", () => {
  const result = normalizeParsed(
    {
      entry_type: "macros",
      entry_date: "yesterday",
      confidence: 0.9,
      macros: { calories: 2100, protein_g: 150, carbs_g: 200, fat_g: 70 },
    },
    resolver,
  );
  assert.equal(result.status, "ok");
  if (result.status === "ok") {
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    assert.equal(result.entry.entryDate, yesterday.toISOString().slice(0, 10));
  }
});

test("low confidence yields needs_confirmation", () => {
  const result = normalizeParsed(
    {
      entry_type: "note",
      entry_date: "today",
      confidence: 0.4,
      note: "Felt great today",
    },
    resolver,
  );
  assert.equal(result.status, "needs_confirmation");
});

test("unknown date is ambiguous", () => {
  const result = normalizeParsed(
    {
      entry_type: "note",
      entry_date: "the other day",
      confidence: 0.9,
      note: "hi",
    },
    resolver,
  );
  assert.equal(result.status, "ambiguous");
});

test("workout with no movements is ambiguous", () => {
  const result = normalizeParsed(
    {
      entry_type: "workout",
      entry_date: "today",
      confidence: 0.9,
      parts: [{ type: "for_time", sets: [] }],
    },
    resolver,
  );
  assert.equal(result.status, "ambiguous");
});

test("far-future date is rejected", () => {
  const result = normalizeParsed(
    {
      entry_type: "note",
      entry_date: "2099-01-01",
      confidence: 0.9,
      note: "x",
    },
    resolver,
  );
  assert.equal(result.status, "ambiguous");
});

test("model rejection surfaces the code + reason", () => {
  const result = normalizeParsed(
    {
      success: false,
      error: "INVALID_MOVEMENT",
      reason: "Could not identify the second exercise in Part 2.",
    },
    resolver,
  );
  assert.equal(result.status, "rejected");
  if (result.status !== "rejected") return;
  assert.equal(result.code, "INVALID_MOVEMENT");
  assert.match(result.reason, /second exercise/);
});

test("out-of-domain rejection carries the code", () => {
  const result = normalizeParsed(
    {
      success: false,
      error: "OUT_OF_DOMAIN",
      reason: "I am Ticket's training intelligence engine.",
    },
    resolver,
  );
  assert.equal(result.status, "rejected");
  if (result.status !== "rejected") return;
  assert.equal(result.code, "OUT_OF_DOMAIN");
});

test("training-context tags are carried through", () => {
  const result = normalizeParsed(
    {
      entry_type: "workout",
      entry_date: "2026-08-12",
      confidence: 0.95,
      needs_confirmation: false,
      context_tags: ["deload", "zone2_recovery"],
      parts: [{ type: "other", sets: [{ movement: "rowing", distance_m: 5000 }] }],
    },
    resolver,
  );
  assert.equal(result.status, "ok");
  if (result.status !== "ok" || result.entry.entryType !== "workout") return;
  assert.deepEqual(result.entry.contextTags, ["deload", "zone2_recovery"]);
});

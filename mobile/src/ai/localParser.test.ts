import assert from "node:assert/strict";
import { test } from "node:test";
import { extractJson, normalizeLocalParsed } from "./localParser";
import { buildLocalParsePrompt, PARSE_JSON_SCHEMA } from "./localPrompt";

const RAW_WORKOUT = {
  success: true,
  entry_type: "workout",
  entry_date: "2026-08-18",
  confidence: 0.95,
  needs_confirmation: false,
  title: "Leg day",
  benchmark_name: "Back Squat",
  context_tags: ["test_week"],
  parts: [
    {
      type: "strength",
      sets: [
        { movement: "Back Squat", reps: 5, weight_kg: 102.06 },
        { movement: "Box Jump", reps: 10, weight_kg: null },
      ],
    },
  ],
};

test("extractJson parses fenced JSON", () => {
  const out = extractJson('```json\n{"a":1}\n```');
  assert.deepEqual(out, { a: 1 });
});

test("extractJson parses JSON with trailing prose", () => {
  const out = extractJson('Here you go: {"a": 1} hope that helps');
  assert.deepEqual(out, { a: 1 });
});

test("extractJson returns null for non-JSON", () => {
  assert.equal(extractJson("no json here at all"), null);
});

test("normalizeLocalParsed maps a workout to camelCase", () => {
  const out = normalizeLocalParsed(RAW_WORKOUT);
  assert.equal(out.status, "ok");
  if (out.status !== "ok") return;
  assert.equal(out.entry.entryType, "workout");
  assert.equal(out.entry.entryDate, "2026-08-18");
  if (out.entry.entryType !== "workout") return;
  assert.equal(out.entry.benchmarkName, "Back Squat");
  assert.deepEqual(out.entry.contextTags, ["test_week"]);
  assert.equal(out.entry.parts[0]!.sets[0]!.weightKg, 102.06);
  assert.equal(out.entry.parts[0]!.sets[0]!.movementId, null);
  assert.equal(out.entry.parts[0]!.sets[1]!.weightKg, null);
});

test("normalizeLocalParsed parses macros", () => {
  const out = normalizeLocalParsed({
    success: true,
    entry_type: "macros",
    entry_date: "2026-08-18",
    confidence: 0.9,
    macros: { meal_name: "Lunch", calories: 640, protein_g: 52, carbs_g: 61, fat_g: 14 },
  });
  assert.equal(out.status, "ok");
  if (out.status !== "ok" || out.entry.entryType !== "macros") return;
  assert.equal(out.entry.calories, 640);
  assert.equal(out.entry.proteinG, 52);
});

test("normalizeLocalParsed rejects off-topic input", () => {
  const out = normalizeLocalParsed({
    success: false,
    error: "OUT_OF_DOMAIN",
    reason: "off topic",
  });
  assert.equal(out.status, "rejected");
  if (out.status !== "rejected") return;
  assert.equal(out.code, "OUT_OF_DOMAIN");
});

test("normalizeLocalParsed flags low confidence for confirmation", () => {
  const out = normalizeLocalParsed({ ...RAW_WORKOUT, confidence: 0.3 });
  assert.equal(out.status, "needs_confirmation");
});

test("normalizeLocalParsed rejects a future date", () => {
  const out = normalizeLocalParsed({ ...RAW_WORKOUT, entry_date: "2999-01-01" });
  assert.equal(out.status, "ambiguous");
});

test("normalizeLocalParsed requires an entry type", () => {
  const out = normalizeLocalParsed({ success: true, entry_date: "2026-08-18" });
  assert.equal(out.status, "ambiguous");
});

test("buildLocalParsePrompt includes the unit rule", () => {
  assert.ok(buildLocalParsePrompt("imperial").includes("IMPERIAL"));
  assert.ok(buildLocalParsePrompt("metric").includes("METRIC"));
});

test("PARSE_JSON_SCHEMA requires the core fields", () => {
  assert.deepEqual(PARSE_JSON_SCHEMA.required, [
    "success",
    "entry_type",
    "entry_date",
    "confidence",
  ]);
});

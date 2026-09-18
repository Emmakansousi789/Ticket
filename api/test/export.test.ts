import assert from "node:assert/strict";
import { test } from "node:test";
import { csvEscape, exportToCsv, toCsv, type UserExport } from "../src/services/export.js";

function emptyExport(): UserExport {
  return {
    exportedAt: "2026-08-21T00:00:00Z",
    profile: {},
    timeline: [],
    workouts: [],
    macros: [],
    prs: [],
    progressions: [],
    goals: [],
    wearableConnections: [],
    coachLinks: [],
    coachNotes: [],
  };
}

test("csvEscape leaves plain values untouched", () => {
  assert.equal(csvEscape("back squat"), "back squat");
  assert.equal(csvEscape(140), "140");
  assert.equal(csvEscape(null), "");
});

test("csvEscape quotes values containing commas, quotes, or newlines", () => {
  assert.equal(csvEscape("a,b"), '"a,b"');
  assert.equal(csvEscape('say "hi"'), '"say ""hi"""');
  assert.equal(csvEscape("line1\nline2"), '"line1\nline2"');
});

test("toCsv emits a header row and data rows", () => {
  const csv = toCsv([
    { a: 1, b: "x" },
    { a: 2, b: "y" },
  ]);
  assert.equal(csv, "a,b\n1,x\n2,y");
});

test("exportToCsv flattens logs, macros, prs, and goals into one table", () => {
  const exp = emptyExport();
  exp.timeline = [
    { entryDate: "2026-08-18", entryType: "workout", source: "ai_chat", payload: {} },
  ];
  exp.macros = [
    {
      entryDate: "2026-08-18",
      mealName: "Lunch",
      calories: 640,
      proteinG: 52,
      carbsG: 61,
      fatG: 14,
    },
  ];
  exp.prs = [
    {
      movement: "Back Squat",
      metric: "weight",
      value: 140,
      achievedAt: "2026-08-16T00:00:00Z",
      type: "pr",
    },
  ];
  exp.goals = [
    {
      name: "Back Squat 150",
      targetValue: 150,
      targetUnit: "kg",
      currentValue: 140,
      status: "active",
      deadline: null,
    },
  ];

  const csv = exportToCsv(exp);
  const lines = csv.split("\n");
  assert.equal(lines[0], "kind,date,type,source,name,value,unit,detail");
  assert.ok(lines.some((l) => l.startsWith("log,2026-08-18,workout,ai_chat")));
  assert.ok(lines.some((l) => l.startsWith("macro,2026-08-18,macros,,Lunch,640,kcal")));
  assert.ok(lines.some((l) => l.startsWith("pr,2026-08-16,pr,,Back Squat,140,weight")));
  assert.ok(lines.some((l) => l.startsWith("goal,,goal,,Back Squat 150,140,kg")));
});

test("exportToCsv is stable for an empty export", () => {
  const csv = exportToCsv(emptyExport());
  assert.equal(csv.split("\n")[0], "kind,date,type,source,name,value,unit,detail");
  assert.equal(csv.split("\n").length, 1);
});

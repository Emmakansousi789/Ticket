import assert from "node:assert/strict";
import { test } from "node:test";
import type { TimelineEntry } from "../api/types";
import { pickRepeatSuggestions, workoutTitleFromEntry } from "./logSuggestions";

function workout(id: string, entryDate: string, title: string): TimelineEntry {
  return {
    id,
    entryDate,
    entryType: "workout",
    source: "ai_chat",
    confidence: 0.9,
    payload: { title },
  };
}

test("pickRepeatSuggestions returns most recent distinct workouts", () => {
  const now = new Date("2026-09-18T12:00:00Z");
  const entries = [
    workout("1", "2026-09-18", "Back squat 5x5 at 225"),
    workout("2", "2026-09-17", "Murph"),
    workout("3", "2026-09-16", "Back squat 5x5 at 225"), // duplicate → skipped
    workout("4", "2026-09-15", "Fran"),
    workout("5", "2026-09-14", "Grace"),
    workout("6", "2026-09-13", "Helen"),
  ];
  const picks = pickRepeatSuggestions(entries, now);
  assert.equal(picks.length, 3);
  assert.equal(picks[0]?.label, "Back squat 5x5 at 225");
  assert.equal(picks[1]?.label, "Murph");
  assert.equal(picks[2]?.label, "Fran");
});

test("pickRepeatSuggestions skips non-workout and stale entries", () => {
  const now = new Date("2026-09-18T12:00:00Z");
  const entries: TimelineEntry[] = [
    {
      id: "m1",
      entryDate: "2026-09-18",
      entryType: "macros",
      source: "ai_image",
      confidence: null,
      payload: { calories: 2000 },
    },
    workout("w1", "2026-08-01", "Ancient workout"), // outside 14-day window
    workout("w2", "2026-09-17", "Fresh workout"),
  ];
  const picks = pickRepeatSuggestions(entries, now);
  assert.equal(picks.length, 1);
  assert.equal(picks[0]?.text, "Fresh workout");
});

test("pickRepeatSuggestions long titles are trimmed for chips", () => {
  const now = new Date("2026-09-18T12:00:00Z");
  const long = "Clean pull 3x3 at 205 then strict press 3x8 at 115 finisher";
  const picks = pickRepeatSuggestions([workout("1", "2026-09-17", long)], now);
  assert.ok(picks[0] && picks[0].label.length <= 28);
  assert.equal(picks[0]?.text, long); // full text preserved for prefill
});

test("pickRepeatSuggestions falls back to rawText when no title", () => {
  const now = new Date("2026-09-18T12:00:00Z");
  const e: TimelineEntry = {
    id: "1",
    entryDate: "2026-09-17",
    entryType: "workout",
    source: "ai_chat",
    confidence: null,
    payload: { rawText: "row 5k" },
  };
  assert.equal(workoutTitleFromEntry(e), "row 5k");
  assert.equal(pickRepeatSuggestions([e], now)[0]?.text, "row 5k");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorkoutThreadMember } from "../api/types";
import { deriveStoryStep, threadStory } from "../lib/progression";

function member(id: string, completedAt: string, movements: string[]): WorkoutThreadMember {
  return { id, timelineEntryId: id, title: null, completedAt, notes: null, movements };
}

test("deriveStoryStep detects weight increase", () => {
  const prev = member("a", "2026-06-01", ["Back squat 5x5 @ 185 lb"]);
  const cur = member("b", "2026-06-15", ["Back squat 5x5 @ 205 lb"]);
  const step = deriveStoryStep(cur, prev);
  assert.equal(step?.label, "Weight up");
  assert.match(step?.detail ?? "", /185 → 205/);
});

test("deriveStoryStep detects movement scaling upgrade", () => {
  const prev = member("a", "2026-06-01", ["Ring rows 3x10"]);
  const cur = member("b", "2026-06-15", ["Pull-ups 3x8"]);
  const step = deriveStoryStep(cur, prev);
  assert.equal(step?.label, "Scaled up");
  assert.match(step?.detail ?? "", /Ring rows → Pull-ups/);
});

test("deriveStoryStep returns null with no previous", () => {
  const cur = member("b", "2026-06-15", ["Back squat @ 205"]);
  assert.equal(deriveStoryStep(cur, null), null);
});

test("threadStory reads newest-first API order chronologically", () => {
  const members = [
    member("3", "2026-06-15", ["Back squat 5x5 @ 205 lb"]),
    member("2", "2026-06-08", ["Back squat 5x5 @ 195 lb"]),
    member("1", "2026-06-01", ["Back squat 5x5 @ 185 lb"]),
  ];
  const story = threadStory(members);
  assert.equal(story.length, 2);
  assert.equal(story[0]?.label, "Weight up"); // 185 → 195 (oldest delta first)
  assert.equal(story[1]?.label, "Weight up"); // 195 → 205
});

test("threadStory with a single session is empty", () => {
  assert.equal(threadStory([member("1", "2026-06-01", ["Fran"])]).length, 0);
});

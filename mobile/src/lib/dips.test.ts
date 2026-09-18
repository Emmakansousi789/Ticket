import assert from "node:assert/strict";
import { test } from "node:test";
import type { TimelineEntry } from "../api/types";
import { computeDips } from "./dips";

const TODAY = "2026-09-17";

function entry(
  entryType: "sleep" | "recovery",
  entryDate: string,
  payload: Record<string, unknown>,
): TimelineEntry {
  return {
    id: `${entryType}-${entryDate}-${JSON.stringify(payload)}`,
    entryDate,
    entryType,
    source: "whoop",
    confidence: null,
    payload,
  } as unknown as TimelineEntry;
}

function sleepScore(score: number, date: string): TimelineEntry {
  return entry("sleep", date, { score });
}

function recoveryScore(score: number, date: string): TimelineEntry {
  return entry("recovery", date, { recoveryScore: score });
}

test("flags a sleep drop >= 10% vs the trailing 7-day average", () => {
  const entries = [
    sleepScore(90, "2026-09-10"),
    sleepScore(88, "2026-09-11"),
    sleepScore(92, "2026-09-12"),
    sleepScore(90, "2026-09-16"),
    sleepScore(60, TODAY), // big drop vs ~90 avg
  ];
  const dips = computeDips(entries, TODAY);
  assert.equal(dips.length, 1);
  assert.equal(dips[0]!.metric, "sleep");
  assert.ok(dips[0]!.pctDrop > 10);
});

test("no dip when today is within 10% of average", () => {
  const entries = [
    sleepScore(90, "2026-09-10"),
    sleepScore(88, "2026-09-11"),
    sleepScore(92, "2026-09-12"),
    sleepScore(85, TODAY), // ~7% drop
  ];
  assert.equal(computeDips(entries, TODAY).length, 0);
});

test("ignores metrics with fewer than 3 prior days of history", () => {
  const entries = [sleepScore(90, "2026-09-15"), sleepScore(40, TODAY)];
  assert.equal(computeDips(entries, TODAY).length, 0);
});

test("skips metrics where today has no reading", () => {
  const entries = [
    sleepScore(90, "2026-09-10"),
    sleepScore(90, "2026-09-11"),
    sleepScore(90, "2026-09-12"),
  ];
  assert.equal(computeDips(entries, TODAY).length, 0);
});

test("flags recovery drops independently of sleep", () => {
  const entries = [
    recoveryScore(80, "2026-09-10"),
    recoveryScore(82, "2026-09-11"),
    recoveryScore(78, "2026-09-12"),
    recoveryScore(40, TODAY),
    sleepScore(90, "2026-09-12"),
    sleepScore(90, TODAY), // sleep fine
  ];
  const dips = computeDips(entries, TODAY);
  assert.equal(dips.length, 1);
  assert.equal(dips[0]!.metric, "recovery");
});

test("uses fallback payload keys (hours, readiness) per provider", () => {
  const entries = [
    entry("sleep", "2026-09-10", { hours: 8 }),
    entry("sleep", "2026-09-11", { hours: 8 }),
    entry("sleep", "2026-09-12", { hours: 8 }),
    entry("sleep", TODAY, { hours: 5 }),
  ];
  const dips = computeDips(entries, TODAY);
  assert.equal(dips.length, 1);
  assert.equal(dips[0]!.metric, "sleep");
});

test("keeps the best reading when a day has multiple entries", () => {
  const entries = [
    sleepScore(90, "2026-09-10"),
    sleepScore(90, "2026-09-11"),
    sleepScore(90, "2026-09-12"),
    // Today: a low nap score and a high night score — best (95) counts.
    sleepScore(50, TODAY),
    sleepScore(95, TODAY),
  ];
  assert.equal(computeDips(entries, TODAY).length, 0);
});

test("flags mood drops vs the trailing week", () => {
  const mood = (score: number, date: string): TimelineEntry =>
    entry("mood" as "sleep", date, { score });
  const entries = [
    mood(8, "2026-09-10"),
    mood(8, "2026-09-11"),
    mood(8, "2026-09-12"),
    mood(4, TODAY), // 50% drop
  ];
  const dips = computeDips(entries, TODAY);
  assert.equal(dips.length, 1);
  assert.equal(dips[0]!.metric, "mood");
  assert.ok(dips[0]!.pctDrop > 10);
});

test("unrelated entries (workouts, notes, macros) are ignored", () => {
  const entries = [
    {
      id: "w",
      entryDate: TODAY,
      entryType: "workout",
      source: "ai_chat",
      confidence: null,
      payload: { score: 1 },
    } as unknown as TimelineEntry,
    {
      id: "n",
      entryDate: TODAY,
      entryType: "note",
      source: "ai_chat",
      confidence: null,
      payload: { score: 1 },
    } as unknown as TimelineEntry,
  ];
  assert.equal(computeDips(entries, TODAY).length, 0);
});

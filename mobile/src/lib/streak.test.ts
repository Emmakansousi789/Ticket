import assert from "node:assert/strict";
import { test } from "node:test";
import { computeStreak, streakTier } from "./streak";

const TODAY = "2026-09-24";

function daysBack(n: number, from: string = TODAY): string {
  return new Date(new Date(`${from}T00:00:00Z`).getTime() - n * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

test("counts consecutive days ending today", () => {
  const keys = [TODAY, daysBack(1), daysBack(2), daysBack(3)];
  assert.equal(computeStreak(keys, TODAY), 4);
});

test("an unlogged today does not zero the streak (grace period)", () => {
  const keys = [daysBack(1), daysBack(2), daysBack(3)];
  assert.equal(computeStreak(keys, TODAY), 3);
});

test("a missed day before the grace window resets the streak", () => {
  const keys = [daysBack(2), daysBack(3)];
  assert.equal(computeStreak(keys, TODAY), 0);
});

test("duplicate and unsorted keys do not inflate the streak", () => {
  const keys = [daysBack(1), TODAY, TODAY, daysBack(2), daysBack(2)];
  assert.equal(computeStreak(keys, TODAY), 3);
});

test("no entries is a zero streak", () => {
  assert.equal(computeStreak([], TODAY), 0);
});

test("milestone tiers fire at day 7, 30 and 100", () => {
  assert.equal(streakTier(0), "none");
  assert.equal(streakTier(6), "none");
  assert.equal(streakTier(7), "week");
  assert.equal(streakTier(29), "week");
  assert.equal(streakTier(30), "month");
  assert.equal(streakTier(99), "month");
  assert.equal(streakTier(100), "century");
});

/**
 * Logging streak derived from timeline day keys (client-side heuristic — no
 * new API or data model). A day counts when the user logged anything on it.
 *
 * Pure functions so the milestone logic is unit-testable under Node.
 */

import { isoDayKey } from "./dates";

/** Milestone tier — the component maps this to the streak icon color. */
export type StreakTier = "none" | "week" | "month" | "century";

/**
 * Consecutive logged days ending today (or yesterday, so an unlogged today
 * doesn't zero the streak until the day is actually over).
 */
export function computeStreak(dayKeys: string[], todayKey: string): number {
  const days = new Set(dayKeys);
  const DAY = 86_400_000;
  let cursor = new Date(`${todayKey}T00:00:00Z`).getTime();
  if (Number.isNaN(cursor)) return 0;
  if (!days.has(todayKey)) {
    cursor -= DAY;
    if (!days.has(isoDayKey(new Date(cursor)))) return 0;
  }
  let streak = 0;
  // Bounded walk: a streak longer than the number of known days is impossible.
  while (streak < dayKeys.length + 1) {
    const key = isoDayKey(new Date(cursor));
    if (!days.has(key)) break;
    streak += 1;
    cursor -= DAY;
  }
  return streak;
}

/** Milestone tier for a streak length: day 7 / day 30 / day 100. */
export function streakTier(days: number): StreakTier {
  if (days >= 100) return "century";
  if (days >= 30) return "month";
  if (days >= 7) return "week";
  return "none";
}

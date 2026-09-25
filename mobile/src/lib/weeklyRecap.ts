import type { Pr, TimelineEntry } from "../api/types";
import { isoDayKey, shortDate } from "./dates";

/**
 * Pure weekly-recap derivation for the Log screen's recap card.
 * No React / fetch — trivially testable.
 */

export type WeeklyRecap = {
  /** ISO date of the Monday the week started on. */
  weekStart: string;
  workouts: number;
  prs: Pr[];
  /** Days (0-7) with at least one entry of any type. */
  activeDays: number;
  /** True when the user logged nothing at all this week. */
  empty: boolean;
};

/** Monday of the week containing `now` (UTC-based ISO date). */
export function weekStartOf(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay(); // 0 = Sunday
  const back = day === 0 ? 6 : day - 1;
  d.setUTCDate(d.getUTCDate() - back);
  return isoDayKey(d);
}

function prList(v: unknown): Pr[] {
  return Array.isArray(v) ? (v as Pr[]) : [];
}

/**
 * Summarize a timeline window (already fetched for the week) into a recap.
 * `prs` are the user's PR records; we keep those achieved this week.
 */
export function buildWeeklyRecap(
  entries: TimelineEntry[],
  prs: Pr[],
  now: Date = new Date(),
): WeeklyRecap {
  const weekStart = weekStartOf(now);
  const weekMs = 7 * 86_400_000;
  const startMs = new Date(`${weekStart}T00:00:00Z`).getTime();
  const endMs = startMs + weekMs;

  let workouts = 0;
  const days = new Set<string>();
  for (const e of entries) {
    const t = new Date(e.entryDate).getTime();
    if (Number.isNaN(t) || t < startMs || t >= endMs) continue;
    days.add(shortDate(e.entryDate));
    if (e.entryType === "workout") workouts += 1;
  }

  const weekPrs = prs.filter((p) => {
    const t = new Date(p.achievedAt).getTime();
    return !Number.isNaN(t) && t >= startMs && t < endMs;
  });

  return {
    weekStart,
    workouts,
    prs: weekPrs,
    activeDays: days.size,
    empty: entries.every((e) => {
      const t = new Date(e.entryDate).getTime();
      return Number.isNaN(t) || t < startMs || t >= endMs;
    }),
  };
}

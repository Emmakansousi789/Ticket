import type { TimelineEntry } from "../api/types";

/**
 * Repeat + suggestion logic for the Log screen.
 *
 * Pure functions (no React, no fetch) so they are trivially testable.
 */

/** A recent workout worth re-logging with one tap. */
export type RepeatSuggestion = {
  /** Raw text to prefill the input with (the workout description). */
  text: string;
  /** Short label shown on the chip (e.g. "Back squat 5x5"). */
  label: string;
  /** ISO date the workout was last logged. */
  lastLoggedAt: string;
};

/** How many distinct recent workouts to offer as one-tap repeats. */
export const MAX_REPEAT_SUGGESTIONS = 3;

/** Lookback window for "recent" workouts. */
export const REPEAT_WINDOW_DAYS = 14;

function asText(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

/**
 * Extract the most user-visible title from a workout timeline entry's payload.
 * Prefers the AI-assigned title, falls back to the first movement line.
 */
export function workoutTitleFromEntry(entry: TimelineEntry): string | null {
  const p = entry.payload ?? {};
  return asText(p.title) ?? asText(p.rawText);
}

/**
 * Pick the most recent distinct workouts from a newest-first timeline for
 * one-tap repeat logging. Distinctness is by normalized title so five entries
 * of the same workout collapse into one chip.
 */
export function pickRepeatSuggestions(
  entries: TimelineEntry[],
  now: Date = new Date(),
): RepeatSuggestion[] {
  const cutoff = now.getTime() - REPEAT_WINDOW_DAYS * 86_400_000;
  const seen = new Set<string>();
  const picks: RepeatSuggestion[] = [];

  for (const e of entries) {
    if (picks.length >= MAX_REPEAT_SUGGESTIONS) break;
    if (e.entryType !== "workout") continue;
    const at = new Date(e.entryDate).getTime();
    if (Number.isNaN(at) || at < cutoff) continue;

    const title = workoutTitleFromEntry(e);
    if (!title) continue;

    const key = title.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) continue;
    seen.add(key);

    picks.push({
      text: title,
      // Trim chip labels to one clean line.
      label: title.length > 28 ? `${title.slice(0, 27)}…` : title,
      lastLoggedAt: e.entryDate,
    });
  }
  return picks;
}

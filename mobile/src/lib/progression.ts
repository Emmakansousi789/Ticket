/**
 * Pure progression-story derivation for workout threads.
 * No React / react-native imports so it runs in plain node tests.
 */

import type { WorkoutThreadMember } from "../api/types";

export type StoryStep = {
  /** e.g. "Weight up", "Time down", "Scaled up" */
  label: string;
  /** e.g. "185 → 205 lb" */
  detail: string;
};

const NUM_RE = /-?\d+(?:\.\d+)?/g;

function numbersIn(s: string): number[] {
  return (s.match(NUM_RE) ?? []).map(Number);
}

/** Pull the movement name (leading non-numeric words) from a session line. */
function movementOf(line: string): string {
  const cleaned = line.replace(/\d+(?:\.\d+)?/g, "").trim();
  return cleaned.split(/\s+(?:x|×|@|at|for|in)\b/i)[0]?.trim() || cleaned;
}

/**
 * Compare one session against the previous session of the same thread.
 * `lines` are the per-session movement summary strings.
 */
export function deriveStoryStep(
  current: WorkoutThreadMember,
  previous: WorkoutThreadMember | null,
): StoryStep | null {
  if (!previous) return null;
  const cur = current.movements.join(" ");
  const prev = previous.movements.join(" ");
  const curNums = numbersIn(cur);
  const prevNums = numbersIn(prev);
  if (curNums.length === 0 || prevNums.length === 0) return null;

  const curMax = Math.max(...curNums);
  const prevMax = Math.max(...prevNums);
  const curMin = Math.min(...curNums.filter((n) => n > 0));
  const prevMin = Math.min(...prevNums.filter((n) => n > 0));

  const unit = /lb|lbs|\.5\b/.test(cur) ? "lb" : /kg|kg\b/.test(cur) ? "kg" : "";

  // Heavier on the top-end number → weight PR story.
  if (curMax > prevMax) {
    return { label: "Weight up", detail: `${prevMax} → ${curMax}${unit ? ` ${unit}` : ""}` };
  }
  // Top number equal but the smallest (e.g. time) dropped → faster.
  if (curMin < prevMin && /min|sec|:|\btime\b/i.test(cur)) {
    return { label: "Time down", detail: `${prevMin} → ${curMin}` };
  }
  // More total numbers usually means more rounds/reps.
  if (curNums.length > prevNums.length) {
    return {
      label: "More volume",
      detail: `${prevNums.length} → ${curNums.length} numbers logged`,
    };
  }
  // Different movement named in the same slot → scaling upgrade.
  const curMove = movementOf(current.movements[0] ?? "");
  const prevMove = movementOf(previous.movements[0] ?? "");
  if (curMove && prevMove && curMove.toLowerCase() !== prevMove.toLowerCase()) {
    return { label: "Scaled up", detail: `${prevMove} → ${curMove}` };
  }
  return null;
}

/** All steps for the thread, oldest → newest. */
export function threadStory(members: WorkoutThreadMember[]): StoryStep[] {
  // API returns newest-first; story reads chronologically.
  const chrono = [...members].reverse();
  const steps: StoryStep[] = [];
  for (let i = 1; i < chrono.length; i++) {
    const cur = chrono[i];
    const prev = chrono[i - 1];
    if (!cur || !prev) continue;
    const step = deriveStoryStep(cur, prev);
    if (step) steps.push(step);
  }
  return steps;
}

/**
 * Narrative header for the thread: "Started X · now Y · N improvements".
 */
export function storySummary(members: WorkoutThreadMember[]): {
  started: string | null;
  now: string | null;
  improvements: number;
} {
  const chrono = [...members].reverse();
  const started = chrono[0]?.movements[0] ?? null;
  const now = chrono.length > 1 ? (chrono[chrono.length - 1]?.movements[0] ?? null) : null;
  return { started, now, improvements: threadStory(members).length };
}

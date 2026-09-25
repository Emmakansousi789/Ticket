import type { WorkoutSet } from "../api/types";
import type { LocalParsedWorkout } from "./localParser";

/**
 * Deterministic fast path for simple strength lines, e.g.
 *   "New back squat PR 6x3 130lbs"
 *   "PR'd my back squat 6x3 130lbs"
 *   "Hit a new PR on back squat, 6x3 at 130lbs"
 *   "Back squat 6x3 130lbs — new PR"
 *   "Back squat 6x3 130lbs"
 *
 * A 1B on-device model is not reliable with "sets x reps" notation, "lbs"
 * suffixes, or PR words interleaved with the movement, so these lines are
 * parsed by regex *before* any inference happens. It only claims input it is
 * certain about (one movement, one sets×reps group, one weight, no dates) and
 * returns null for anything else so the model/server parser takes over.
 *
 * Mirrored server-side at api/src/services/strengthFastPath.ts — keep the two
 * in sync (same tests, same cases).
 */

const LB_TO_KG = 0.453_592;

export type StrengthFastPathResult = {
  entry: LocalParsedWorkout;
  /** High but not perfect — the format is certain, the canonical name isn't. */
  confidence: number;
  /** The text explicitly claimed a PR ("new PR", "PR'd", "personal record"). */
  mentionsPr: boolean;
};

/** Anything date-shaped goes to the model (it resolves relative dates). */
const DATE_HINT =
  /\b(yesterday|today|tonight|last\s+(night|mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?|sun(day)?))\b|\b\d{1,2}\/\d{1,2}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d+\s*(day|week|month|year)s?\s+ago\b/i;

/** "6x3", "6 x 3", "6×3" — first number is SETS, second is REPS. */
const SETS_X_REPS_RE = /(\d{1,3})\s*[x×*]\s*(\d{1,4})\b/gi;

/** "130lbs", "130 lb", "60 kg" — explicit unit wins over the preference. */
const UNIT_WEIGHT_RE = /(\d{1,4}(?:\.\d+)?)\s*(lbs|lb|pound|pounds|kgs|kg|kilogram|kilograms)\b/gi;

/** PR/1RM phrasing — context, never a reason to reject the entry. */
const PR_RE = /\bprs?\b|pr['’]d|personal\s+records?|new\s+best|\b1\s?rm\b/i;

/** Words that are never part of a movement name. */
const FILLER_RE =
  /\b(pr['’]?s?|prd|new|personal|records?|best|hit|hits|my|me|the|a|an|on|at|just|again|lifted|did|log(?:ged)?|some|more)\b/gi;

function titleCase(s: string): string {
  const t = s.trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function cleanMovement(head: string): string | null {
  const words = head
    .toLowerCase()
    .replace(/[—–\-:,!?.()[\]]+/g, " ")
    .replace(FILLER_RE, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && /^[a-z][a-z']*$/.test(w));
  if (words.length === 0 || words.length > 4) return null;
  return words.join(" ");
}

/** Remove the first occurrence of `needle` from `s`. */
function without(s: string, start: number, length: number): string {
  return s.slice(0, start) + " " + s.slice(start + length);
}

function toKg(value: number, unit: string | null, unitPreference: "metric" | "imperial"): number {
  if (unit && /^(lb|lbs|pound|pounds)$/i.test(unit)) return value * LB_TO_KG;
  if (unit) return value; // explicit kg
  return unitPreference === "imperial" ? value * LB_TO_KG : value;
}

/**
 * Parse a simple strength line, or return null when the input is anything
 * more complex (dates, multiple movements, metcon, macros, notes).
 */
export function parseStrengthLine(
  text: string,
  unitPreference: "metric" | "imperial" = "imperial",
): StrengthFastPathResult | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 160) return null;
  if (DATE_HINT.test(trimmed)) return null;

  const setsMatches = [...trimmed.matchAll(SETS_X_REPS_RE)];
  if (setsMatches.length !== 1) return null;
  const m = setsMatches[0]!;
  const setCount = Number.parseInt(m[1]!, 10);
  const reps = Number.parseInt(m[2]!, 10);
  if (!(setCount >= 1 && setCount <= 50) || !(reps >= 1 && reps <= 1000)) return null;

  const head = trimmed.slice(0, m.index!);
  let rest = without(trimmed, m.index!, m[0].length);

  // Weight: explicit unit first, then a bare number (unit = preference).
  const unitMatches = [...rest.matchAll(UNIT_WEIGHT_RE)];
  let weightKg: number | null = null;
  if (unitMatches.length === 1) {
    const w = unitMatches[0]!;
    const value = Number.parseFloat(w[1]!);
    if (!(value > 0)) return null;
    weightKg = toKg(value, w[2]!, unitPreference);
    rest = without(rest, w.index!, w[0].length);
  } else if (unitMatches.length === 0) {
    const bare = /(?:\s|^)(\d{1,4}(?:\.\d+)?)(?=\s|$)/.exec(rest);
    if (bare) {
      const value = Number.parseFloat(bare[1]!);
      if (!(value > 0)) return null;
      weightKg = toKg(value, null, unitPreference);
      rest = without(rest, bare.index!, bare[0].length);
    }
  } else {
    return null; // two explicit weights — let the model look
  }
  if (weightKg == null || weightKg <= 0) return null;

  // Leftover digits mean something more complex is going on ("then row …").
  if (/\d/.test(rest)) return null;

  const movement = cleanMovement(head);
  if (!movement) return null;

  const mentionsPr = PR_RE.test(trimmed);
  const display = titleCase(movement);
  const sets: WorkoutSet[] = Array.from({ length: setCount }, () => ({
    movement: display,
    movementId: null, // resolved server-side on /ai/confirm
    reps,
    weightKg: Math.round(weightKg * 1000) / 1000,
    distanceM: null,
    durationSeconds: null,
    rounds: null,
    notes: mentionsPr ? "PR" : null,
  }));

  const entry: LocalParsedWorkout = {
    entryType: "workout",
    entryDate: todayIso(),
    title: display,
    notes: mentionsPr ? "PR" : null,
    parts: [
      {
        name: null,
        type: "strength",
        rounds: null,
        timeCapSeconds: null,
        durationSeconds: null,
        result: null,
        notes: null,
        sets,
      },
    ],
    contextTags: [],
    benchmarkName: display,
  };
  return { entry, confidence: 0.95, mentionsPr };
}

function todayIso(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

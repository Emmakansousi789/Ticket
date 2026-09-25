import { todayKey } from "../lib/dates.js";
import type { ParsedSet, ParsedWorkout } from "./parser.js";

/**
 * Deterministic fast path for simple strength lines, e.g.
 *   "New back squat PR 6x3 130lbs"
 *   "PR'd my back squat 6x3 130lbs"
 *   "Hit a new PR on back squat, 6x3 at 130lbs"
 *   "Back squat 6x3 130lbs — new PR"
 *   "Back squat 6x3 130lbs"
 *
 * Runs before the AI so notation like "sets x reps" ("6x3"), "lbs" suffixes,
 * and PR words interleaved with the movement are parsed deterministically
 * instead of relying on the model. Returns null for anything more complex
 * (dates, multiple movements, metcon, macros) so the AI path takes over.
 *
 * Mirrored on-device at mobile/src/ai/strengthFastPath.ts — keep the two in
 * sync (same tests, same cases).
 */

const LB_TO_KG = 0.453_592;

export type StrengthFastPathResult = {
  entry: ParsedWorkout;
  confidence: number;
  mentionsPr: boolean;
};

const DATE_HINT =
  /\b(yesterday|today|tonight|last\s+(night|mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?|sun(day)?))\b|\b\d{1,2}\/\d{1,2}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d+\s*(day|week|month|year)s?\s+ago\b/i;

const SETS_X_REPS_RE = /(\d{1,3})\s*[x×*]\s*(\d{1,4})\b/gi;

const UNIT_WEIGHT_RE = /(\d{1,4}(?:\.\d+)?)\s*(lbs|lb|pound|pounds|kgs|kg|kilogram|kilograms)\b/gi;

const PR_RE = /\bprs?\b|pr['’]d|personal\s+records?|new\s+best|\b1\s?rm\b/i;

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

function without(s: string, start: number, length: number): string {
  return s.slice(0, start) + " " + s.slice(start + length);
}

function toKg(value: number, unit: string | null, unitPreference: "metric" | "imperial"): number {
  if (unit && /^(lb|lbs|pound|pounds)$/i.test(unit)) return value * LB_TO_KG;
  if (unit) return value; // explicit kg
  return unitPreference === "imperial" ? value * LB_TO_KG : value;
}

/** Parse a simple strength line, or null when the AI parser should take over. */
export function parseStrengthLine(
  text: string,
  unitPreference: "metric" | "imperial" = "metric",
  timeZone = "UTC",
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

  if (/\d/.test(rest)) return null;

  const movement = cleanMovement(head);
  if (!movement) return null;

  const mentionsPr = PR_RE.test(trimmed);
  const display = titleCase(movement);
  const sets: ParsedSet[] = Array.from({ length: setCount }, () => ({
    movement: display,
    movementId: null, // resolved below via the movement resolver
    reps,
    weightKg: Math.round(weightKg * 1000) / 1000,
    distanceM: null,
    durationSeconds: null,
    rounds: null,
    notes: mentionsPr ? "PR" : null,
  }));

  const entry: ParsedWorkout = {
    entryType: "workout",
    entryDate: todayKey(timeZone),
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

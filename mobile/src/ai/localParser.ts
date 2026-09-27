import type {
  ParsedEntry,
  ParsedMacros,
  ParsedNote,
  ParsedWorkout,
  WorkoutPart,
  WorkoutSet,
} from "../api/types";

/**
 * Normalizes the raw JSON emitted by the local model into the same structured
 * entry contract the backend's /ai/confirm endpoint accepts. This mirrors
 * api/src/services/parser.ts (normalizeParsed) but is dependency-free so it
 * runs on-device — no Zod here; validation is hand-rolled and strict.
 *
 * Movement resolution (canonical movement IDs) is intentionally NOT done
 * locally: /ai/confirm re-validates the entry server-side and resolves
 * movement names there, exactly like the server-parsed path.
 */

export type LocalRejectCode =
  "AMBIGUOUS_INPUT" | "INVALID_MOVEMENT" | "CONFLICTING_METRICS" | "PARSE_FAILED" | "OUT_OF_DOMAIN";

/** A workout entry carrying the optional benchmark/context hints for confirm. */
export type LocalParsedWorkout = ParsedWorkout & {
  contextTags: string[];
  benchmarkName: string | null;
};

export type LocalParsedEntry = LocalParsedWorkout | ParsedMacros | ParsedNote;

export type LocalParseOutcome =
  | { status: "ok"; entry: LocalParsedEntry; confidence: number }
  | {
      status: "needs_confirmation";
      entry: LocalParsedEntry;
      confidence: number;
      reasons: string[];
    }
  | { status: "ambiguous"; reasons: string[] }
  | { status: "rejected"; code: LocalRejectCode; reason: string };

const REJECT_CODES: LocalRejectCode[] = [
  "AMBIGUOUS_INPUT",
  "INVALID_MOVEMENT",
  "CONFLICTING_METRICS",
  "PARSE_FAILED",
  "OUT_OF_DOMAIN",
];

const PART_TYPES = ["for_time", "amrap", "emom", "rounds", "strength", "skill", "other"] as const;

// ---- primitive coercers ----------------------------------------------------

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown, max = 200): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, max);
  return s.length > 0 ? s : null;
}

function num(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  return v;
}

function int(v: unknown): number | null {
  const n = num(v);
  return n == null ? null : Math.round(n);
}

// ---- date handling --------------------------------------------------------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function todayKey(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function coerceDate(raw: unknown, reasons: string[]): string | null {
  if (typeof raw !== "string" || !DATE_RE.test(raw)) {
    reasons.push(`Unrecognized date "${String(raw)}"`);
    return null;
  }
  const today = Date.parse(`${todayKey()}T00:00:00`);
  const ms = Date.parse(`${raw}T00:00:00`);
  if (Number.isNaN(ms)) {
    reasons.push(`Unrecognized date "${raw}"`);
    return null;
  }
  const DAY = 86_400_000;
  if (ms - today > DAY) {
    reasons.push(`Date ${raw} is in the future`);
    return null;
  }
  if (today - ms > 5 * 365 * DAY) {
    reasons.push(`Date ${raw} is more than 5 years ago`);
    return null;
  }
  return raw;
}

// ---- normalization ---------------------------------------------------------

function buildSet(raw: unknown): WorkoutSet | null {
  if (!isObj(raw)) return null;
  const movement = str(raw.movement, 200);
  if (!movement) return null;
  return {
    movement,
    movementId: null, // resolved server-side on /ai/confirm
    reps: int(raw.reps),
    weightKg: num(raw.weight_kg),
    distanceM: num(raw.distance_m),
    durationSeconds: int(raw.duration_seconds),
    rounds: int(raw.rounds),
    notes: str(raw.notes, 2000),
  };
}

function buildPart(raw: unknown): WorkoutPart | null {
  if (!isObj(raw)) return null;
  const sets = Array.isArray(raw.sets)
    ? (raw.sets.map(buildSet).filter((s): s is WorkoutSet => s != null) as WorkoutSet[])
    : [];
  if (sets.length === 0) return null;
  const type = PART_TYPES.includes(raw.type as (typeof PART_TYPES)[number])
    ? (raw.type as WorkoutPart["type"])
    : "other";
  return {
    name: str(raw.name, 200),
    type,
    rounds: int(raw.rounds),
    timeCapSeconds: int(raw.time_cap_seconds),
    durationSeconds: int(raw.duration_seconds),
    result: str(raw.result, 200),
    notes: str(raw.notes, 2000),
    sets,
  };
}

const CONTEXT_TAGS = ["deload", "test_week", "zone2_recovery", "physical_therapy"];

export function normalizeLocalParsed(raw: unknown): LocalParseOutcome {
  const reasons: string[] = [];
  if (!isObj(raw)) {
    return { status: "ambiguous", reasons: ["The model returned no valid data"] };
  }

  if (raw.success === false) {
    const code = REJECT_CODES.includes(raw.error as LocalRejectCode)
      ? (raw.error as LocalRejectCode)
      : "AMBIGUOUS_INPUT";
    return {
      status: "rejected",
      code,
      reason: str(raw.reason, 1000) ?? "Could not interpret that input",
    };
  }

  const entryType = raw.entry_type;
  if (entryType !== "workout" && entryType !== "macros" && entryType !== "note") {
    return { status: "ambiguous", reasons: ["The model did not return an entry type"] };
  }

  const entryDate = coerceDate(raw.entry_date, reasons);
  if (!entryDate) return { status: "ambiguous", reasons };

  const confidence =
    typeof raw.confidence === "number" && Number.isFinite(raw.confidence)
      ? Math.max(0, Math.min(1, raw.confidence))
      : 0.5;

  let entry: LocalParsedEntry;

  if (entryType === "workout") {
    const parts = Array.isArray(raw.parts)
      ? (raw.parts.map(buildPart).filter((p): p is WorkoutPart => p != null) as WorkoutPart[])
      : [];
    if (parts.length === 0) {
      return { status: "ambiguous", reasons: ["No movements were detected in the workout"] };
    }
    const contextTags = Array.isArray(raw.context_tags)
      ? (raw.context_tags.filter((t): t is string =>
          CONTEXT_TAGS.includes(t as string),
        ) as string[])
      : [];
    entry = {
      entryType: "workout",
      entryDate,
      title: str(raw.title, 200),
      notes: str(raw.notes, 5000),
      parts,
      contextTags,
      benchmarkName: str(raw.benchmark_name, 200),
    };
  } else if (entryType === "macros") {
    const m = isObj(raw.macros) ? raw.macros : {};
    const calories = int(m.calories);
    const proteinG = num(m.protein_g);
    const carbsG = num(m.carbs_g);
    const fatG = num(m.fat_g);
    if (calories == null && proteinG == null && carbsG == null && fatG == null) {
      return { status: "ambiguous", reasons: ["No macro values were detected"] };
    }
    entry = {
      entryType: "macros",
      entryDate,
      mealName: str(m.meal_name, 120),
      calories,
      proteinG,
      carbsG,
      fatG,
      notes: str(raw.notes, 5000),
    };
  } else {
    const text = str(raw.note, 5000);
    if (!text) {
      return { status: "ambiguous", reasons: ["No note text was detected"] };
    }
    entry = { entryType: "note", entryDate, text };
  }

  if (raw.needs_confirmation === true) {
    reasons.push("The AI flagged this entry for confirmation");
    return { status: "needs_confirmation", entry, confidence, reasons };
  }
  if (confidence < 0.6) {
    return {
      status: "needs_confirmation",
      entry,
      confidence,
      reasons: [...reasons, "Low extraction confidence"],
    };
  }
  return { status: "ok", entry, confidence };
}

/**
 * Slice out the balanced object/array that starts at `start`, ignoring braces
 * that live inside JSON strings. Returns null when the text runs out before the
 * opening delimiter is closed, which is how a truncated model reply is
 * distinguished from a complete one.
 */
function sliceBalanced(candidate: string, start: number): string | null {
  const open = candidate[start];
  const close = open === "{" ? "}" : "]";

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];

    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return candidate.slice(start, i + 1);
    }
  }
  return null;
}

/** Extract the first JSON object from model output that may be fenced/commented. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? (fenced[1] ?? trimmed) : trimmed;

  const start = candidate.search(/[\[{]/);
  if (start === -1) return null;

  const slice = sliceBalanced(candidate, start);
  if (slice === null) return null;

  try {
    return JSON.parse(slice);
  } catch {
    return null;
  }
}

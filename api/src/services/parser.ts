import { z } from "zod";
import { env } from "../config/env.js";
import { coerceDateKey, todayKey } from "../lib/dates.js";
import { Errors } from "../lib/errors.js";
import { sanitizeNullable, sanitizeText } from "../lib/sanitize.js";
import type { RawParsed } from "./gemini.js";

// ---------------------------------------------------------------------------
// Normalized entry types
// ---------------------------------------------------------------------------

export type WorkoutPartType =
  "for_time" | "amrap" | "emom" | "rounds" | "strength" | "skill" | "other";

export type ParsedSet = {
  movement: string;
  movementId: string | null;
  reps: number | null;
  weightKg: number | null;
  distanceM: number | null;
  durationSeconds: number | null;
  rounds: number | null;
  notes: string | null;
};

export type ParsedPart = {
  name: string | null;
  type: WorkoutPartType;
  rounds: number | null;
  timeCapSeconds: number | null;
  durationSeconds: number | null;
  result: string | null;
  notes: string | null;
  sets: ParsedSet[];
};

export type ParsedWorkout = {
  entryType: "workout";
  entryDate: string;
  title: string | null;
  notes: string | null;
  parts: ParsedPart[];
  contextTags: string[];
  // Named benchmark/lift hint emitted by the AI (e.g. "Fran", "Back Squat").
  // Resolved to a benchmark_id server-side in services/benchmarks.ts.
  benchmarkName: string | null;
};

export type ParsedMacros = {
  entryType: "macros";
  entryDate: string;
  mealName: string | null;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  notes: string | null;
};

export type ParsedNote = {
  entryType: "note";
  entryDate: string;
  text: string;
};

export type ParsedEntry = ParsedWorkout | ParsedMacros | ParsedNote;

/** Structured rejection codes emitted by the model when it cannot parse input. */
export type AiRejectCode =
  "AMBIGUOUS_INPUT" | "INVALID_MOVEMENT" | "CONFLICTING_METRICS" | "PARSE_FAILED" | "OUT_OF_DOMAIN";

export type ParseResult =
  | { status: "ok"; entry: ParsedEntry; confidence: number }
  | { status: "needs_confirmation"; entry: ParsedEntry; confidence: number; reasons: string[] }
  | { status: "ambiguous"; reasons: string[] }
  | { status: "rejected"; code: AiRejectCode; reason: string };

// ---------------------------------------------------------------------------
// Raw AI output schema (re-validated server-side, never trusted)
// ---------------------------------------------------------------------------

const rawSetSchema = z.object({
  movement: z.string().trim().min(1).max(200),
  reps: z.number().int().min(0).max(100_000).nullable().optional(),
  weight_kg: z.number().min(0).max(10_000).nullable().optional(),
  distance_m: z.number().min(0).max(1_000_000).nullable().optional(),
  duration_seconds: z.number().int().min(0).max(86_400).nullable().optional(),
  rounds: z.number().int().min(0).max(10_000).nullable().optional(),
  notes: z.string().max(2_000).nullable().optional(),
});

const rawPartSchema = z.object({
  name: z.string().max(200).nullable().optional(),
  type: z.enum(["for_time", "amrap", "emom", "rounds", "strength", "skill", "other"]).optional(),
  rounds: z.number().int().min(0).max(10_000).nullable().optional(),
  time_cap_seconds: z.number().int().min(0).max(86_400).nullable().optional(),
  duration_seconds: z.number().int().min(0).max(86_400).nullable().optional(),
  result: z.string().max(200).nullable().optional(),
  notes: z.string().max(2_000).nullable().optional(),
  sets: z.array(rawSetSchema).optional(),
});

const rawMacrosSchema = z.object({
  meal_name: z.string().max(120).nullable().optional(),
  calories: z.number().int().min(0).max(50_000).nullable().optional(),
  protein_g: z.number().min(0).max(5_000).nullable().optional(),
  carbs_g: z.number().min(0).max(5_000).nullable().optional(),
  fat_g: z.number().min(0).max(5_000).nullable().optional(),
});

const CONTEXT_TAGS = ["deload", "test_week", "zone2_recovery", "physical_therapy"] as const;
const AI_REJECT_CODES = [
  "AMBIGUOUS_INPUT",
  "INVALID_MOVEMENT",
  "CONFLICTING_METRICS",
  "PARSE_FAILED",
  "OUT_OF_DOMAIN",
] as const;

const rawEntrySchema = z.object({
  success: z.boolean().optional(),
  error: z.enum(AI_REJECT_CODES).optional(),
  reason: z.string().max(1_000).optional(),
  entry_type: z.enum(["workout", "macros", "note"]).optional(),
  entry_date: z.string().min(1).max(64).optional(),
  confidence: z.number().min(0).max(1).optional(),
  needs_confirmation: z.boolean().optional(),
  title: z.string().max(200).nullable().optional(),
  notes: z.string().max(5_000).nullable().optional(),
  context_tags: z.array(z.enum(CONTEXT_TAGS)).optional(),
  benchmark_name: z.string().max(200).nullable().optional(),
  parts: z.array(rawPartSchema).optional(),
  macros: rawMacrosSchema.nullable().optional(),
  note: z.string().max(5_000).nullable().optional(),
});

export type MovementResolver = (name: string) => { id: string } | null;

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

const nullish = <T>(v: T | null | undefined): T | null => (v == null ? null : v);

function coerceDate(raw: string | undefined, reasons: string[], timeZone = "UTC"): string | null {
  if (!raw) {
    reasons.push("No date could be determined");
    return null;
  }
  const key = coerceDateKey(raw, timeZone);
  if (!key) {
    reasons.push(`Unrecognized date "${raw}"`);
    return null;
  }
  const today = todayKey(timeZone);
  // Reject far-future and implausibly old dates.
  const ms = Date.parse(`${key}T00:00:00Z`);
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  if (ms - todayMs > 86_400_000) {
    reasons.push(`Date ${key} is in the future`);
    return null;
  }
  if (todayMs - ms > 5 * 365 * 86_400_000) {
    reasons.push(`Date ${key} is more than 5 years ago`);
    return null;
  }
  return key;
}

export function normalizeParsed(
  raw: RawParsed,
  resolveMovement: MovementResolver,
  timeZone = "UTC",
): ParseResult {
  const parsed = rawEntrySchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "ambiguous", reasons: ["The AI output failed validation"] };
  }
  const data = parsed.data;
  const reasons: string[] = [];

  if (data.success === false) {
    const code: AiRejectCode = data.error ?? "AMBIGUOUS_INPUT";
    return {
      status: "rejected",
      code,
      reason: sanitizeText(data.reason ?? "", 1000) || "Could not interpret that input",
    };
  }

  if (!data.entry_type) {
    return { status: "ambiguous", reasons: ["The AI output did not include an entry type"] };
  }

  const entryDate = coerceDate(data.entry_date, reasons, timeZone);
  if (!entryDate) {
    return { status: "ambiguous", reasons };
  }

  const confidence = data.confidence ?? 0.5;

  const buildSet = (set: z.infer<typeof rawSetSchema>): ParsedSet => {
    const movement = sanitizeText(set.movement, 200);
    const resolved = resolveMovement(movement);
    return {
      movement,
      movementId: resolved?.id ?? null,
      reps: nullish(set.reps),
      weightKg: nullish(set.weight_kg),
      distanceM: nullish(set.distance_m),
      durationSeconds: nullish(set.duration_seconds),
      rounds: nullish(set.rounds),
      notes: sanitizeNullable(set.notes, 2000),
    };
  };

  let entry: ParsedEntry;

  if (data.entry_type === "workout") {
    const parts = (data.parts ?? []).map((p) => ({
      name: sanitizeNullable(p.name, 200),
      type: (p.type ?? "other") as WorkoutPartType,
      rounds: nullish(p.rounds),
      timeCapSeconds: nullish(p.time_cap_seconds),
      durationSeconds: nullish(p.duration_seconds),
      result: sanitizeNullable(p.result, 200),
      notes: sanitizeNullable(p.notes, 2000),
      sets: (p.sets ?? []).map(buildSet),
    }));
    const setCount = parts.reduce((n, p) => n + p.sets.length, 0);
    if (setCount === 0) {
      return { status: "ambiguous", reasons: ["No movements were detected in the workout"] };
    }
    entry = {
      entryType: "workout",
      entryDate,
      title: sanitizeNullable(data.title, 200),
      notes: sanitizeNullable(data.notes, 5000),
      parts,
      contextTags: data.context_tags ?? [],
      benchmarkName: sanitizeNullable(data.benchmark_name, 200),
    };
  } else if (data.entry_type === "macros") {
    const m = data.macros ?? {};
    if (!m.calories && !m.protein_g && !m.carbs_g && !m.fat_g) {
      return { status: "ambiguous", reasons: ["No macro values were detected"] };
    }
    entry = {
      entryType: "macros",
      entryDate,
      mealName: sanitizeNullable(m.meal_name, 120),
      calories: nullish(m.calories),
      proteinG: nullish(m.protein_g),
      carbsG: nullish(m.carbs_g),
      fatG: nullish(m.fat_g),
      notes: sanitizeNullable(data.notes, 5000),
    };
  } else {
    if (!data.note?.trim()) {
      return { status: "ambiguous", reasons: ["No note text was detected"] };
    }
    entry = { entryType: "note", entryDate, text: sanitizeText(data.note, 5000) };
  }

  const wantsConfirm = data.needs_confirmation === true;
  const lowConfidence = confidence < env.AI_MIN_CONFIDENCE;

  if (wantsConfirm || lowConfidence) {
    if (wantsConfirm) reasons.push("The AI flagged this entry for confirmation");
    if (lowConfidence) reasons.push("Low extraction confidence");
    return { status: "needs_confirmation", entry, confidence, reasons };
  }
  return { status: "ok", entry, confidence };
}

/** Throw a typed error for the ambiguous case when a route wants a hard fail. */
export function ambiguousOrThrow(result: ParseResult): ParseResult {
  if (result.status === "ambiguous") {
    throw Errors.ambiguous("Could not interpret that input", result.reasons);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Client-facing schemas (used by /ai/confirm to re-validate a confirmed entry)
// ---------------------------------------------------------------------------

export const parsedSetSchema = z.object({
  movement: z.string().trim().min(1).max(200),
  movementId: z.string().nullable(),
  reps: z.number().int().min(0).max(100_000).nullable(),
  weightKg: z.number().min(0).max(10_000).nullable(),
  distanceM: z.number().min(0).max(1_000_000).nullable(),
  durationSeconds: z.number().int().min(0).max(86_400).nullable(),
  rounds: z.number().int().min(0).max(10_000).nullable(),
  notes: z.string().max(2_000).nullable(),
});

export const parsedPartSchema = z.object({
  name: z.string().max(200).nullable(),
  type: z.enum(["for_time", "amrap", "emom", "rounds", "strength", "skill", "other"]),
  rounds: z.number().int().min(0).max(10_000).nullable(),
  timeCapSeconds: z.number().int().min(0).max(86_400).nullable(),
  durationSeconds: z.number().int().min(0).max(86_400).nullable(),
  result: z.string().max(200).nullable(),
  notes: z.string().max(2_000).nullable(),
  sets: z.array(parsedSetSchema).min(1),
});

export const parsedEntrySchema = z.discriminatedUnion("entryType", [
  z.object({
    entryType: z.literal("workout"),
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    title: z.string().max(200).nullable(),
    notes: z.string().max(5_000).nullable(),
    contextTags: z.array(z.string().min(1).max(50)).default([]),
    benchmarkName: z.string().max(200).nullable().default(null),
    parts: z.array(parsedPartSchema).min(1),
  }),
  z.object({
    entryType: z.literal("macros"),
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    mealName: z.string().max(120).nullable(),
    calories: z.number().int().min(0).max(50_000).nullable(),
    proteinG: z.number().min(0).max(5_000).nullable(),
    carbsG: z.number().min(0).max(5_000).nullable(),
    fatG: z.number().min(0).max(5_000).nullable(),
    notes: z.string().max(5_000).nullable(),
  }),
  z.object({
    entryType: z.literal("note"),
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    text: z.string().trim().min(1).max(5_000),
  }),
]);

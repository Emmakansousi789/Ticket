import { and, desc, eq } from "drizzle-orm";
import { db, type QueryExecutor } from "../db/client.js";
import { movements, workoutParts, workoutSets, workoutThreads, workouts } from "../db/schema.js";
import { id } from "../lib/id.js";

/**
 * Workout threading: recognize that two logs are the same core workout even
 * when variables change (heavier weight, faster time, higher box). Each user
 * gets "threads" — a signature of the workout's movement/rep structure — and
 * every matching log is linked so history is one tap away.
 *
 * Matching deliberately ignores weights, distances, durations, and equipment
 * numbers: those are *variations*, not different workouts. Only the movement
 * and rep/round structure define a thread.
 */

// ---------------------------------------------------------------------------
// Pure matching logic (unit-tested under Node)
// ---------------------------------------------------------------------------

export type SignaturePart = {
  rounds: number | null;
  timeCapSeconds: number | null;
  /** One entry per set: "movement|reps" (movement normalized, reps kept). */
  sets: string[];
};

export type WorkoutSignature = SignaturePart[];

/** Normalize a movement name for comparison: lowercase, trimmed, singular-ish. */
export function normalizeMovementName(raw: string | null | undefined): string {
  return (raw ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\b(sit ups|situps)\b/g, "situps")
    .trim();
}

/**
 * Build a fuzzy signature from parsed workout parts. Weights, distances and
 * durations are excluded on purpose — they are the variables that change
 * between sessions of the same workout.
 */
export function workoutSignature(
  parts: Array<{
    rounds?: number | null;
    timeCapSeconds?: number | null;
    sets: Array<{ movement?: string | null; movementRaw?: string | null; reps?: number | null }>;
  }>,
): WorkoutSignature {
  return parts.map((part) => {
    const seen = new Set<string>();
    const sets: string[] = [];
    for (const set of part.sets) {
      const movement = normalizeMovementName(set.movement ?? set.movementRaw);
      if (!movement) continue;
      const key = `${movement}|${set.reps ?? "*"}`;
      if (seen.has(key)) continue;
      seen.add(key);
      sets.push(key);
    }
    return {
      rounds: part.rounds ?? null,
      timeCapSeconds: part.timeCapSeconds ?? null,
      sets: sets.sort(),
    };
  });
}

/** Jaccard similarity over non-empty sets: |A ∩ B| / |A ∪ B|. */
export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const item of a) if (b.has(item)) shared += 1;
  return shared / (a.size + b.size - shared);
}

/** Set of movement names appearing anywhere in a signature. */
function movementKeys(sig: WorkoutSignature): Set<string> {
  const keys = new Set<string>();
  for (const part of sig) {
    for (const s of part.sets) keys.add(s.split("|")[0] ?? "");
  }
  keys.delete("");
  return keys;
}

/** Set of "movement|reps" strings across all parts. */
function structureKeys(sig: WorkoutSignature): Set<string> {
  const keys = new Set<string>();
  for (const part of sig) for (const s of part.sets) keys.add(s);
  return keys;
}

/** Overlap of the movements used (ignores rep counts). */
export function movementOverlap(a: WorkoutSignature, b: WorkoutSignature): number {
  return jaccard(movementKeys(a), movementKeys(b));
}

/** Overlap of the full movement+rep structure. */
export function structureOverlap(a: WorkoutSignature, b: WorkoutSignature): number {
  return jaccard(structureKeys(a), structureKeys(b));
}

const MOVEMENT_OVERLAP_THRESHOLD = 0.6;
const STRUCTURE_OVERLAP_THRESHOLD = 0.5;

/**
 * Decide whether two signatures describe the same core workout: the movement
 * vocabulary must substantially overlap AND the rep structure must broadly
 * match. Tolerates small parsing drift (extra rest set, one rep count off).
 */
export function isSameThread(a: WorkoutSignature, b: WorkoutSignature): boolean {
  return (
    movementOverlap(a, b) >= MOVEMENT_OVERLAP_THRESHOLD &&
    structureOverlap(a, b) >= STRUCTURE_OVERLAP_THRESHOLD
  );
}

/** Human-readable thread name: explicit title, else top movements. */
export function threadName(title: string | null | undefined, sig: WorkoutSignature): string {
  const clean = (title ?? "").trim();
  if (clean) return clean.slice(0, 200);
  const names = [...movementKeys(sig)]
    .slice(0, 3)
    .map((m) => m.replace(/\b\w/g, (c) => c.toUpperCase()));
  return names.length > 0 ? names.join(", ").slice(0, 200) : "Workout";
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

/** Raw parsed-part shape saveWorkout receives (before DB rows exist). */
export type ParsedPartInput = {
  rounds?: number | null;
  timeCapSeconds?: number | null;
  sets: Array<{ movement?: string | null; movementRaw?: string | null; reps?: number | null }>;
};

/**
 * Find a matching thread for this workout, or create a new one. Runs inside
 * saveWorkout's transaction so the thread and workout link commit atomically.
 */
export async function findOrCreateThread(
  userId: string,
  title: string | null,
  parts: ParsedPartInput[],
  executor: QueryExecutor = db,
): Promise<string> {
  const signature = workoutSignature(parts);
  if (signature.every((p) => p.sets.length === 0)) {
    // Nothing comparable (no recognizable movements) — no threading.
    return "";
  }

  const existing = await executor
    .select({ id: workoutThreads.id, signature: workoutThreads.signature })
    .from(workoutThreads)
    .where(eq(workoutThreads.userId, userId));

  for (const thread of existing) {
    const candidate = thread.signature as unknown;
    if (!Array.isArray(candidate)) continue;
    if (isSameThread(signature, candidate as WorkoutSignature)) return thread.id;
  }

  const [created] = await executor
    .insert(workoutThreads)
    .values({
      id: id(),
      userId,
      name: threadName(title, signature),
      signature,
    })
    .returning({ id: workoutThreads.id });
  return created?.id ?? "";
}

/**
 * Recompute and return a thread's member workouts — chronological, with the
 * movement summary and the variable values (weight/time) that changed between
 * sessions so the progression is visible.
 */
export async function loadThreadHistory(threadId: string) {
  const [thread] = await db
    .select()
    .from(workoutThreads)
    .where(eq(workoutThreads.id, threadId))
    .limit(1);
  if (!thread) return null;

  const rows = await db
    .select({
      id: workouts.id,
      timelineEntryId: workouts.timelineEntryId,
      title: workouts.title,
      completedAt: workouts.completedAt,
      notes: workouts.notes,
    })
    .from(workouts)
    .where(eq(workouts.threadId, threadId))
    .orderBy(desc(workouts.completedAt));

  const members = await Promise.all(
    rows.map(async (w) => {
      const parts = await db
        .select({ id: workoutParts.id, name: workoutParts.name, order: workoutParts.order })
        .from(workoutParts)
        .where(eq(workoutParts.workoutId, w.id))
        .orderBy(workoutParts.order);
      const sets = await db
        .select({
          partId: workoutSets.workoutPartId,
          movement: movements.canonicalName,
          movementRaw: workoutSets.movementRaw,
          reps: workoutSets.reps,
          weightKg: workoutSets.weightKg,
          distanceM: workoutSets.distanceM,
          durationSeconds: workoutSets.durationSeconds,
          rounds: workoutSets.rounds,
        })
        .from(workoutSets)
        .innerJoin(workoutParts, eq(workoutSets.workoutPartId, workoutParts.id))
        .leftJoin(movements, eq(workoutSets.movementId, movements.id))
        .where(eq(workoutParts.workoutId, w.id))
        .orderBy(workoutParts.order, workoutSets.order);
      const movementsSummary = summarizeSets(sets);
      return { ...w, movements: movementsSummary };
    }),
  );

  return { thread, members };
}

type SetRow = {
  partId: string;
  movement: string | null;
  movementRaw: string | null;
  reps: number | null;
  weightKg: number | null;
  distanceM: number | null;
  durationSeconds: number | null;
  rounds: number | null;
};

/** Compact "3x Back squat @ 100kg, 400m Run" style summary per workout. */
function summarizeSets(sets: SetRow[]): string[] {
  const byPart = new Map<string, SetRow[]>();
  for (const s of sets) {
    const list = byPart.get(s.partId) ?? [];
    list.push(s);
    byPart.set(s.partId, list);
  }
  const lines: string[] = [];
  for (const list of byPart.values()) {
    const parts = list.map((s) => {
      const movement = s.movement ?? s.movementRaw ?? "Unknown";
      const bits: string[] = [];
      if (s.weightKg) bits.push(`${trimNum(s.weightKg)}kg`);
      if (s.durationSeconds) bits.push(`${s.durationSeconds}s`);
      else if (s.distanceM) bits.push(`${trimNum(s.distanceM)}m`);
      if (s.reps) bits.push(`${s.reps} reps`);
      return bits.length > 0 ? `${movement} @ ${bits.join(" ")}` : movement;
    });
    lines.push(parts.join(", "));
  }
  return lines;
}

function trimNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

/** Number of workouts sharing this thread — used for feed badges. */
export async function countThreadMembers(threadId: string): Promise<number> {
  const rows = await db
    .select({ id: workouts.id })
    .from(workouts)
    .where(and(eq(workouts.threadId, threadId)));
  return rows.length;
}

import { db } from "../db/client.js";
import { decryptJson, encryptJson } from "../lib/secretBox.js";
import {
  macros,
  movements,
  timelineEntries,
  workoutParts,
  workouts,
  workoutSets,
  type TimelineEntry,
} from "../db/schema.js";
import { and, eq } from "drizzle-orm";
import { id } from "../lib/id.js";
import { toDateKey } from "../lib/dates.js";
import { applyPrEngine } from "./prEngine.js";
import { ensureMovement } from "./movements.js";
import { applyGoalEngine, buildNoteCandidates, buildWorkoutCandidates } from "./goals.js";
import { detectWorkoutBenchmark } from "./benchmarks.js";
import { estimateOneRepMax } from "./e1rm.js";
import { detectMood } from "./structuredParse.js";
import { findOrCreateThread } from "./workoutThreads.js";
import type { ParsedMacros, ParsedNote, ParsedWorkout } from "./parser.js";
import type { StructuredCategories } from "./structuredParse.js";

/**
 * Delete a single timeline entry (undo of a just-saved log), scoped to the
 * owner. FK cascades remove the linked workout/macros rows and their sets.
 * PR records and progression events are historical maxima and intentionally
 * left intact so undoing a log never rewrites PR history.
 */
export async function deleteTimelineEntry(userId: string, entryId: string): Promise<boolean> {
  const [owned] = await db
    .select({ id: timelineEntries.id })
    .from(timelineEntries)
    .where(and(eq(timelineEntries.id, entryId), eq(timelineEntries.userId, userId)))
    .limit(1);
  if (!owned) return false;
  await db.delete(timelineEntries).where(eq(timelineEntries.id, entryId));
  return true;
}

export type EntrySource =
  | "ai_chat"
  | "ai_voice"
  | "ai_image"
  | "manual"
  | "whoop"
  | "garmin"
  | "apple_health"
  | "google_health_connect";

type AppendArgs = {
  entryType: TimelineEntry["entryType"];
  source: EntrySource;
  entryDate: string;
  payload?: Record<string, unknown>;
  confidence?: number | null;
  providerExternalId?: string | null;
};

export async function appendTimelineEntry(
  userId: string,
  args: AppendArgs,
): Promise<TimelineEntry> {
  const [entry] = await db
    .insert(timelineEntries)
    .values({
      id: id(),
      userId,
      entryType: args.entryType,
      source: args.source,
      entryDate: new Date(`${args.entryDate}T00:00:00Z`),
      payload: args.payload ?? {},
      confidence: args.confidence ?? null,
      providerExternalId: args.providerExternalId ?? null,
    })
    .returning();
  return entry!;
}

function inferUnit(set: {
  weightKg: number | null;
  distanceM: number | null;
  durationSeconds: number | null;
}): "weight" | "distance" | "time" | "reps" {
  if (set.weightKg) return "weight";
  if (set.distanceM) return "distance";
  if (set.durationSeconds) return "time";
  return "reps";
}

export async function saveWorkout(
  userId: string,
  workout: ParsedWorkout,
  source: EntrySource,
  confidence: number,
  achievedAt: Date = new Date(),
  categories?: StructuredCategories | null,
) {
  const benchmark = await detectWorkoutBenchmark(workout);
  const threadId = await findOrCreateThread(userId, workout.title, workout.parts);
  return db.transaction(async (tx) => {
    const entry = await tx
      .insert(timelineEntries)
      .values({
        id: id(),
        userId,
        entryType: "workout",
        source,
        entryDate: new Date(`${workout.entryDate}T00:00:00Z`),
        payload: {
          title: workout.title,
          partCount: workout.parts.length,
          setCount: workout.parts.reduce((n, p) => n + p.sets.length, 0),
          contextTags: workout.contextTags,
          categories: categories ?? null,
          // Denormalized so feed cards can link to the workout's thread
          // history without loading full detail.
          threadId: threadId || null,
        },
        confidence,
      })
      .returning()
      .then((r) => r[0]!);

    const [w] = await tx
      .insert(workouts)
      .values({
        id: id(),
        userId,
        timelineEntryId: entry.id,
        title: workout.title,
        completedAt: achievedAt,
        notes: workout.notes,
        benchmarkId: benchmark?.benchmarkId ?? null,
        benchmarkValue: benchmark?.value ?? null,
        threadId: threadId || null,
      })
      .returning();

    const prInputs: Parameters<typeof applyPrEngine>[1] = [];
    for (const [i, part] of workout.parts.entries()) {
      const [wp] = await tx
        .insert(workoutParts)
        .values({
          id: id(),
          workoutId: w!.id,
          order: i,
          name: part.name,
          type: part.type,
          rounds: part.rounds,
          timeCapSeconds: part.timeCapSeconds,
          durationSeconds: part.durationSeconds,
          result: part.result,
          notes: part.notes,
        })
        .returning();

      for (const [j, set] of part.sets.entries()) {
        // Unknown movements become canonical rows so future logs match & PR.
        const movement = set.movementId
          ? { id: set.movementId }
          : await ensureMovement(set.movement, inferUnit(set), tx);
        const [ws] = await tx
          .insert(workoutSets)
          .values({
            id: id(),
            workoutPartId: wp!.id,
            order: j,
            movementId: movement.id,
            movementRaw: set.movement,
            reps: set.reps,
            weightKg: set.weightKg,
            e1rmKg: estimateOneRepMax(set.weightKg, set.reps),
            distanceM: set.distanceM,
            durationSeconds: set.durationSeconds,
            rounds: set.rounds,
            notes: set.notes,
          })
          .returning();
        prInputs.push({
          setDbId: ws!.id,
          movementId: movement.id,
          movementRaw: set.movement,
          reps: set.reps,
          weightKg: set.weightKg,
          distanceM: set.distanceM,
          durationSeconds: set.durationSeconds,
          rounds: set.rounds,
        });
      }
    }

    const engine = await applyPrEngine(userId, prInputs, achievedAt, tx);
    const { goalHits } = await applyGoalEngine(
      userId,
      buildWorkoutCandidates(workout, achievedAt),
      tx,
    );
    return {
      entry,
      workout: w!,
      prs: engine.prs,
      progressions: engine.progressions,
      goalHits,
    };
  });
}

export async function saveMacros(
  userId: string,
  m: ParsedMacros,
  source: EntrySource,
  confidence: number,
  categories?: StructuredCategories | null,
) {
  return db.transaction(async (tx) => {
    const entry = await tx
      .insert(timelineEntries)
      .values({
        id: id(),
        userId,
        entryType: "macros",
        source,
        entryDate: new Date(`${m.entryDate}T00:00:00Z`),
        payload: {
          calories: m.calories,
          proteinG: m.proteinG,
          carbsG: m.carbsG,
          fatG: m.fatG,
          categories: categories ?? null,
        },
        confidence,
      })
      .returning()
      .then((r) => r[0]!);

    const [row] = await tx
      .insert(macros)
      .values({
        id: id(),
        userId,
        timelineEntryId: entry.id,
        entryDate: new Date(`${m.entryDate}T00:00:00Z`),
        mealName: m.mealName,
        calories: m.calories,
        proteinG: m.proteinG,
        carbsG: m.carbsG,
        fatG: m.fatG,
      })
      .returning();
    return { entry, macros: row! };
  });
}

/**
 * Health payloads (wearable sleep/recovery/strain/etc.) are encrypted at rest.
 * The timeline stores `{ _enc: "..." }`; reads go through deserializeHealthPayload.
 */
export function serializeHealthPayload(obj: unknown): { _enc: string } {
  return { _enc: encryptJson(obj) };
}

export function deserializeHealthPayload<T = unknown>(payload: unknown): T {
  if (payload && typeof payload === "object" && "_enc" in payload) {
    return decryptJson<T>((payload as { _enc: string })._enc);
  }
  return payload as T;
}

export type SetDetail = {
  id: string;
  order: number;
  movementId: string | null;
  movementRaw: string | null;
  movement: string | null;
  reps: number | null;
  weightKg: number | null;
  e1rmKg: number | null;
  distanceM: number | null;
  durationSeconds: number | null;
  rounds: number | null;
  notes: string | null;
};

export type WorkoutPartDetail = {
  id: string;
  order: number;
  name: string | null;
  type: string;
  sets: SetDetail[];
};

export type TimelineDetail = {
  workout?: typeof workouts.$inferSelect | null;
  parts?: WorkoutPartDetail[];
  macros?: typeof macros.$inferSelect | null;
} | null;

/**
 * Load the rich detail (workout parts + sets with movement names, or macros)
 * for a timeline entry. Shared by the athlete and coach timeline views.
 */
export async function loadTimelineDetail(entry: TimelineEntry): Promise<TimelineDetail> {
  if (entry.entryType === "workout") {
    const [w] = await db
      .select()
      .from(workouts)
      .where(eq(workouts.timelineEntryId, entry.id))
      .limit(1);
    if (w) {
      const parts = await db
        .select()
        .from(workoutParts)
        .where(eq(workoutParts.workoutId, w.id))
        .orderBy(workoutParts.order);
      const partsWithSets = await Promise.all(
        parts.map(async (p) => {
          const sets = await db
            .select({
              id: workoutSets.id,
              order: workoutSets.order,
              movementId: workoutSets.movementId,
              movementRaw: workoutSets.movementRaw,
              movement: movements.canonicalName,
              reps: workoutSets.reps,
              weightKg: workoutSets.weightKg,
              e1rmKg: workoutSets.e1rmKg,
              distanceM: workoutSets.distanceM,
              durationSeconds: workoutSets.durationSeconds,
              rounds: workoutSets.rounds,
              notes: workoutSets.notes,
            })
            .from(workoutSets)
            .leftJoin(movements, eq(workoutSets.movementId, movements.id))
            .where(eq(workoutSets.workoutPartId, p.id))
            .orderBy(workoutSets.order);
          return { ...p, sets };
        }),
      );
      // threadId is part of the workouts row and rides along for the
      // "History of this workout" link.
      return { workout: w, parts: partsWithSets };
    }
  } else if (entry.entryType === "macros") {
    const [m] = await db.select().from(macros).where(eq(macros.timelineEntryId, entry.id)).limit(1);
    return { macros: m ?? null };
  }
  return null;
}

export function serializeTimelineEntry(entry: TimelineEntry) {
  return {
    id: entry.id,
    entryDate: toDateKey(entry.entryDate),
    entryType: entry.entryType,
    source: entry.source,
    confidence: entry.confidence,
    payload: deserializeHealthPayload(entry.payload),
  };
}

export async function saveNote(
  userId: string,
  note: ParsedNote,
  source: EntrySource,
  confidence: number,
  categories?: StructuredCategories | null,
) {
  const entry = await appendTimelineEntry(userId, {
    entryType: "note",
    source,
    entryDate: note.entryDate,
    payload: { text: note.text, categories: categories ?? null },
    confidence,
  });

  // A mood/energy statement in the note also lands as its own chartable
  // `mood` timeline entry so vitality views can track it over time.
  const mood = detectMood(note.text);
  if (mood) {
    await appendTimelineEntry(userId, {
      entryType: "mood",
      source,
      entryDate: note.entryDate,
      payload: { score: mood.score, label: mood.label },
      confidence,
    });
  }

  const { goalHits } = await applyGoalEngine(userId, buildNoteCandidates(note));

  return { entry, goalHits };
}

import { and, desc, eq, gte } from "drizzle-orm";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import {
  macros,
  movements,
  prRecords,
  timelineEntries,
  workoutParts,
  workouts,
  workoutSets,
} from "../db/schema.js";
import { deserializeHealthPayload } from "./timeline.js";
import { toDateKey } from "../lib/dates.js";
import { isHealthEntryType } from "../lib/healthTypes.js";
import {
  distanceUnit,
  round1,
  toDisplayDistance,
  toDisplayWeight,
  weightUnit,
  type UnitPreference,
} from "../lib/units.js";

const since = new Date(Date.now() - env.AI_QUERY_HISTORY_DAYS * 86_400_000);
const sinceKey = toDateKey(since);

export type QuerySources = {
  prs: number;
  workouts: number;
  macros: number;
  health: number;
  total: number;
};

export type QueryContext = {
  context: string;
  sources: QuerySources;
  sourceEntryIds: string[];
};

export async function buildHistoryContext(
  userId: string,
  unitPreference: UnitPreference = "metric",
): Promise<QueryContext> {
  const prs = await db
    .select({
      movement: movements.canonicalName,
      metric: prRecords.metric,
      value: prRecords.value,
      achievedAt: prRecords.achievedAt,
    })
    .from(prRecords)
    .innerJoin(movements, eq(prRecords.movementId, movements.id))
    .where(eq(prRecords.userId, userId))
    .orderBy(desc(prRecords.achievedAt))
    .limit(500);

  const wUnit = weightUnit(unitPreference);
  const dUnit = distanceUnit(unitPreference);
  const displayPr = (p: (typeof prs)[number]) => {
    if (p.metric === "weight")
      return { ...p, value: round1(toDisplayWeight(p.value, unitPreference)), unit: wUnit };
    if (p.metric === "distance")
      return { ...p, value: round1(toDisplayDistance(p.value, unitPreference)), unit: dUnit };
    return { ...p, unit: null };
  };

  const recentWorkouts = await db
    .select({
      id: workouts.id,
      timelineEntryId: workouts.timelineEntryId,
      title: workouts.title,
      completedAt: workouts.completedAt,
    })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), gte(workouts.completedAt, since)))
    .orderBy(desc(workouts.completedAt))
    .limit(100);

  const workoutDetails = [];
  for (const w of recentWorkouts) {
    const parts = await db
      .select()
      .from(workoutParts)
      .where(eq(workoutParts.workoutId, w.id))
      .orderBy(workoutParts.order);
    const setRows = [];
    for (const p of parts) {
      const sets = await db
        .select({
          movement: movements.canonicalName,
          movementRaw: workoutSets.movementRaw,
          reps: workoutSets.reps,
          weightKg: workoutSets.weightKg,
          distanceM: workoutSets.distanceM,
          durationSeconds: workoutSets.durationSeconds,
        })
        .from(workoutSets)
        .leftJoin(movements, eq(workoutSets.movementId, movements.id))
        .where(eq(workoutSets.workoutPartId, p.id))
        .orderBy(workoutSets.order);
      setRows.push({
        part: p.name ?? p.type,
        sets: sets.map((s) => ({
          movement: s.movement,
          movementRaw: s.movementRaw,
          reps: s.reps,
          weightKg: s.weightKg != null ? round1(toDisplayWeight(s.weightKg, unitPreference)) : null,
          distanceM:
            s.distanceM != null ? round1(toDisplayDistance(s.distanceM, unitPreference)) : null,
          durationSeconds: s.durationSeconds,
          weightUnit: wUnit,
          distanceUnit: dUnit,
        })),
      });
    }
    workoutDetails.push({
      id: w.id,
      timelineEntryId: w.timelineEntryId,
      title: w.title,
      completedAt: w.completedAt,
      parts: setRows,
    });
  }

  const macroRows = await db
    .select()
    .from(macros)
    .where(and(eq(macros.userId, userId), gte(macros.entryDate, new Date(`${sinceKey}T00:00:00Z`))))
    .orderBy(desc(macros.entryDate))
    .limit(200);

  const wearableEntries = await db
    .select()
    .from(timelineEntries)
    .where(
      and(
        eq(timelineEntries.userId, userId),
        gte(timelineEntries.entryDate, new Date(`${sinceKey}T00:00:00Z`)),
      ),
    )
    .orderBy(desc(timelineEntries.entryDate))
    .limit(1000);

  const healthEntries = wearableEntries.filter((e) => isHealthEntryType(e.entryType));

  const health = healthEntries.map((e) => ({
    date: toDateKey(e.entryDate),
    type: e.entryType,
    source: e.source,
    data: deserializeHealthPayload(e.payload),
  }));

  // Provenance: every entry type that actually contributed to the context.
  const sourceEntryIds = [
    ...recentWorkouts.map((w) => w.timelineEntryId),
    ...macroRows.map((m) => m.timelineEntryId),
    ...healthEntries.map((e) => e.id),
  ];

  const sources: QuerySources = {
    prs: prs.length,
    workouts: recentWorkouts.length,
    macros: macroRows.length,
    health: healthEntries.length,
    total: prs.length + recentWorkouts.length + macroRows.length + healthEntries.length,
  };

  const context = JSON.stringify({
    units: { weight: wUnit, distance: dUnit },
    prs: prs.map(displayPr),
    workouts: workoutDetails,
    macros: macroRows.map((m) => ({
      date: toDateKey(m.entryDate),
      meal: m.mealName,
      calories: m.calories,
      proteinG: m.proteinG,
      carbsG: m.carbsG,
      fatG: m.fatG,
    })),
    health,
  });

  return { context, sources, sourceEntryIds };
}

import type { FastifyInstance } from "fastify";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/client.js";
import { benchmarks, movements, workoutParts, workouts, workoutSets } from "../../db/schema.js";
import { Errors } from "../../lib/errors.js";
import { toDateKey } from "../../lib/dates.js";
import { parseParams, uuidSchema } from "../../lib/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import {
  computeAttemptDelta,
  listBenchmarks,
  summarizeAttempts,
  type AttemptPoint,
  type BenchmarkScoring,
} from "../../services/benchmarks.js";
import { round1, toDisplayWeight, weightUnit, type UnitPreference } from "../../lib/units.js";
import { summarizeStrength, type StrengthSetRow } from "../../services/e1rm.js";

export function serializeBenchmark(b: typeof benchmarks.$inferSelect) {
  return {
    id: b.id,
    name: b.name,
    category: b.category,
    scoringType: b.scoringType,
  };
}

/**
 * Present attempts in the user's preferred unit. Only weight-scored
 * benchmarks convert (kg -> lb); time/reps/rounds pass through untouched.
 */
function convertAttempts(
  attempts: AttemptPoint[],
  scoring: BenchmarkScoring,
  pref: UnitPreference,
): AttemptPoint[] {
  if (scoring !== "weight") return attempts;
  return attempts.map((a) => ({ ...a, value: round1(toDisplayWeight(a.value, pref)) }));
}

/** A user's attempts at a single benchmark, joined from their workouts. */
async function loadAttempts(userId: string, benchmarkId: string): Promise<AttemptPoint[]> {
  const rows = await db
    .select({
      value: workouts.benchmarkValue,
      completedAt: workouts.completedAt,
    })
    .from(workouts)
    .where(
      and(
        eq(workouts.userId, userId),
        eq(workouts.benchmarkId, benchmarkId),
        isNotNull(workouts.benchmarkValue),
        isNotNull(workouts.completedAt),
      ),
    )
    .orderBy(asc(workouts.completedAt));
  return rows.map((r) => ({ value: r.value!, date: r.completedAt! }));
}

export async function statsRoutes(app: FastifyInstance): Promise<void> {
  // Estimated 1RM (e1RM) strength progress per lift movement.
  app.get("/stats/strength", { preHandler: requireAuth }, async (req) => {
    const rows = await db
      .select({
        movementId: workoutSets.movementId,
        movement: movements.canonicalName,
        weightKg: workoutSets.weightKg,
        reps: workoutSets.reps,
        e1rmKg: workoutSets.e1rmKg,
        completedAt: workouts.completedAt,
      })
      .from(workoutSets)
      .innerJoin(workoutParts, eq(workoutSets.workoutPartId, workoutParts.id))
      .innerJoin(workouts, eq(workoutParts.workoutId, workouts.id))
      .leftJoin(movements, eq(workoutSets.movementId, movements.id))
      .where(eq(workouts.userId, req.auth.sub));

    const lifts = summarizeStrength(rows as StrengthSetRow[], req.auth.unitPreference);
    return { unit: weightUnit(req.auth.unitPreference), lifts };
  });

  // Reference list of all benchmark definitions (for pickers).
  app.get("/stats/benchmarks", { preHandler: requireAuth }, async () => {
    const list = await listBenchmarks();
    return { benchmarks: list.map(serializeBenchmark) };
  });

  // Best + most recent result for every benchmark the user has logged.
  app.get("/stats/benchmarks/summary", { preHandler: requireAuth }, async (req) => {
    const rows = await db
      .select({
        id: benchmarks.id,
        name: benchmarks.name,
        category: benchmarks.category,
        scoringType: benchmarks.scoringType,
        value: workouts.benchmarkValue,
        completedAt: workouts.completedAt,
      })
      .from(workouts)
      .innerJoin(benchmarks, eq(workouts.benchmarkId, benchmarks.id))
      .where(
        and(
          eq(workouts.userId, req.auth.sub),
          isNotNull(workouts.benchmarkValue),
          isNotNull(workouts.completedAt),
        ),
      );

    const grouped = new Map<
      string,
      {
        id: string;
        name: string;
        category: string;
        scoringType: BenchmarkScoring;
        attempts: AttemptPoint[];
      }
    >();
    for (const r of rows) {
      const g = grouped.get(r.id) ?? {
        id: r.id,
        name: r.name,
        category: r.category,
        scoringType: r.scoringType,
        attempts: [],
      };
      g.attempts.push({ value: r.value!, date: r.completedAt! });
      grouped.set(r.id, g);
    }

    const pref = req.auth.unitPreference;
    const summary = [...grouped.values()]
      .map((g) => {
        const sorted = convertAttempts(
          [...g.attempts].sort((a, b) => a.date.getTime() - b.date.getTime()),
          g.scoringType,
          pref,
        );
        const stats = summarizeAttempts(g.scoringType, sorted);
        return {
          id: g.id,
          name: g.name,
          category: g.category,
          scoringType: g.scoringType,
          unit: g.scoringType === "weight" ? weightUnit(pref) : null,
          best: stats.best,
          recent: stats.recent,
          count: stats.count,
          trend: sorted.map((a) => ({
            date: toDateKey(a.date),
            value: a.value,
          })),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    return { benchmarks: summary };
  });

  // Full history for one benchmark, chronological, with delta from the prior attempt.
  app.get("/stats/benchmarks/:benchmarkId/history", { preHandler: requireAuth }, async (req) => {
    const { benchmarkId } = parseParams(z.object({ benchmarkId: uuidSchema }), req.params);
    const [benchmark] = await db
      .select()
      .from(benchmarks)
      .where(eq(benchmarks.id, benchmarkId))
      .limit(1);
    if (!benchmark) throw Errors.notFound("Benchmark not found");

    const attempts = convertAttempts(
      await loadAttempts(req.auth.sub, benchmarkId),
      benchmark.scoringType,
      req.auth.unitPreference,
    );
    const stats = summarizeAttempts(benchmark.scoringType, attempts);
    const history = attempts.map((a, i) => {
      const delta =
        i === 0
          ? null
          : computeAttemptDelta(benchmark.scoringType, attempts[i - 1]!.value, a.value);
      return {
        date: toDateKey(a.date),
        value: a.value,
        delta,
        isBest: a.value === stats.best,
      };
    });

    return {
      benchmark: serializeBenchmark(benchmark),
      unit: benchmark.scoringType === "weight" ? weightUnit(req.auth.unitPreference) : null,
      best: stats.best,
      recent: stats.recent,
      count: stats.count,
      history,
    };
  });
}

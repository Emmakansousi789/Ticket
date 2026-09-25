import { and, desc, eq, ne } from "drizzle-orm";
import { db, type QueryExecutor } from "../db/client.js";
import {
  movements,
  prRecords,
  progressionEvents,
  users,
  type ProgressionEvent,
  type PrRecord,
} from "../db/schema.js";
import { id } from "../lib/id.js";
import { round1, toDisplayWeight, weightUnit } from "../lib/units.js";
import { notifyClientEvent } from "./notifications.js";

export type SetInput = {
  setDbId: string;
  movementId: string | null;
  movementRaw: string | null;
  reps: number | null;
  weightKg: number | null;
  distanceM: number | null;
  durationSeconds: number | null;
  rounds: number | null;
};

type Metric = "weight" | "reps" | "time" | "distance" | "rounds";

/**
 * Equipment change detection: pull the last height/height-unit token out of a
 * raw movement string ("box jump 20in", "24-inch box jump"). Returns the
 * normalized "<height><unit>" token, or null when the text carries none.
 */
// Trailing (?![a-zA-Z]) instead of \b: a trailing quote (24") has no word
// char after it, so \b would fail at end-of-string.
// Optional hyphen covers "30-inch"; \s* covers "24 inch"; (?![a-zA-Z]) (not
// \b) because a trailing quote has no word char after it.
const EQUIPMENT_HEIGHT_RE = /(\d{1,3}(?:\.\d)?)\s*-?\s*(?:"|″|in(?:ch(?:es)?)?)(?![a-zA-Z])/i;

export function extractEquipmentHeight(raw: string | null): string | null {
  if (!raw) return null;
  const match = EQUIPMENT_HEIGHT_RE.exec(raw);
  if (!match) return null;
  const inches = Number.parseFloat(match[1]!);
  if (!Number.isFinite(inches) || inches <= 0) return null;
  return `${inches}in`;
}

/**
 * Time-based PRs are "lower is better"; every other metric is "higher is
 * better".
 */
const LOWER_IS_BETTER = new Set<Metric>(["time"]);

export type PrEngineResult = {
  prs: PrRecord[];
  progressions: ProgressionEvent[];
};

/**
 * Evaluate newly-saved workout sets: record PRs per (movement, metric) and
 * detect progression events when a user logs a harder variation in a movement
 * family than they've ever logged before.
 */
export async function applyPrEngine(
  userId: string,
  sets: SetInput[],
  achievedAt: Date,
  executor: QueryExecutor = db,
): Promise<PrEngineResult> {
  const prs: PrRecord[] = [];
  const progressions: ProgressionEvent[] = [];

  for (const set of sets) {
    if (!set.movementId) continue;

    const candidates: Array<{ metric: Metric; value: number }> = [];
    if (set.weightKg && set.weightKg > 0)
      candidates.push({ metric: "weight", value: set.weightKg });
    if (set.reps && set.reps > 0) candidates.push({ metric: "reps", value: set.reps });
    if (set.distanceM && set.distanceM > 0)
      candidates.push({ metric: "distance", value: set.distanceM });
    if (set.rounds && set.rounds > 0) candidates.push({ metric: "rounds", value: set.rounds });
    if (set.durationSeconds && set.durationSeconds > 0)
      candidates.push({ metric: "time", value: set.durationSeconds });

    for (const c of candidates) {
      const best = await currentBest(userId, set.movementId, c.metric, executor);
      const isBetter =
        best == null ? true : LOWER_IS_BETTER.has(c.metric) ? c.value < best : c.value > best;
      if (!isBetter) continue;

      // One record per (movement, metric): when a progressive update arrives
      // (heavier weight, faster time, more reps/distance), replace the prior
      // best in place rather than piling up redundant PR rows.
      await executor
        .delete(prRecords)
        .where(
          and(
            eq(prRecords.userId, userId),
            eq(prRecords.movementId, set.movementId),
            eq(prRecords.metric, c.metric),
          ),
        );
      const [row] = await executor
        .insert(prRecords)
        .values({
          id: id(),
          userId,
          movementId: set.movementId,
          workoutSetId: set.setDbId,
          metric: c.metric,
          value: c.value,
          achievedAt,
          type: "pr",
        })
        .returning();
      if (row) prs.push(row);
    }

    // Progression detection within the movement's family.
    const movement = await executor
      .select()
      .from(movements)
      .where(eq(movements.id, set.movementId))
      .limit(1)
      .then((r) => r[0]);
    if (!movement?.progressionFamily || movement.progressionRank <= 1) continue;
    const prev = await previousBestInFamily(
      userId,
      movement.progressionFamily,
      movement.id,
      executor,
    );
    if (prev && movement.progressionRank > prev.rank) {
      const [event] = await executor
        .insert(progressionEvents)
        .values({
          id: id(),
          userId,
          family: movement.progressionFamily,
          fromMovementId: prev.movementId,
          toMovementId: movement.id,
          achievedAt,
        })
        .returning();
      if (event) progressions.push(event);
      continue;
    }

    // Equipment-only change on the same movement: a logged height token that
    // is strictly higher than the best one previously recorded for this
    // movement (e.g. box jump 20in → box jump 24in).
    const height = extractEquipmentHeight(set.movementRaw);
    if (height) {
      const prevHeight = await previousEquipmentHeight(userId, set.movementId, executor);
      if (prevHeight && heightInches(height) > heightInches(prevHeight)) {
        const [event] = await executor
          .insert(progressionEvents)
          .values({
            id: id(),
            userId,
            family: movement.progressionFamily ?? set.movementRaw ?? "equipment",
            toMovementId: movement.id,
            kind: "equipment_change",
            detail: `${prevHeight} → ${height}`,
            achievedAt,
          })
          .returning();
        if (event) progressions.push(event);
      }
    }
  }

  if (prs.length > 0) {
    const [first] = prs;
    // Storage is kg; show the push notification in the user's display unit.
    const [owner] = await executor
      .select({ unitPreference: users.unitPreference })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const pref = owner?.unitPreference ?? "imperial";
    const shown = first
      ? first.metric === "weight"
        ? `${round1(toDisplayWeight(first.value, pref))} ${weightUnit(pref)}`
        : `${first.metric} ${first.value}`
      : "";
    notifyClientEvent(userId, {
      kind: "pr",
      message: `${prs.length} new PR${prs.length > 1 ? "s" : ""}${shown ? ` (${shown})` : ""}`,
    });
  }

  return { prs, progressions };
}

async function currentBest(
  userId: string,
  movementId: string,
  metric: Metric,
  executor: QueryExecutor = db,
): Promise<number | null> {
  const rows = await executor
    .select({ value: prRecords.value })
    .from(prRecords)
    .where(
      and(
        eq(prRecords.userId, userId),
        eq(prRecords.movementId, movementId),
        eq(prRecords.metric, metric),
      ),
    )
    .orderBy(LOWER_IS_BETTER.has(metric) ? prRecords.value : desc(prRecords.value))
    .limit(1);
  return rows[0]?.value ?? null;
}

async function previousBestInFamily(
  userId: string,
  family: string,
  excludeMovementId: string,
  executor: QueryExecutor = db,
): Promise<{ movementId: string; rank: number } | null> {
  const rows = await executor
    .select({
      movementId: movements.id,
      rank: movements.progressionRank,
    })
    .from(prRecords)
    .innerJoin(movements, eq(prRecords.movementId, movements.id))
    .where(
      and(
        eq(prRecords.userId, userId),
        eq(movements.progressionFamily, family),
        ne(movements.id, excludeMovementId),
      ),
    )
    .orderBy(desc(movements.progressionRank), desc(prRecords.achievedAt))
    .limit(1);
  return rows[0] ? { movementId: rows[0].movementId, rank: rows[0].rank } : null;
}

/**
 * Best (highest) equipment height previously logged for a movement, from the
 * movement's own PR rows: the set that set any PR carries the raw text we
 * parse heights from, stored in prRecords via the workout set.
 * Falls back to scanning prior progression events so repeats don't re-fire.
 */
async function previousEquipmentHeight(
  userId: string,
  movementId: string,
  executor: QueryExecutor,
): Promise<string | null> {
  const events = await executor
    .select({ detail: progressionEvents.detail })
    .from(progressionEvents)
    .where(
      and(
        eq(progressionEvents.userId, userId),
        eq(progressionEvents.toMovementId, movementId),
        eq(progressionEvents.kind, "equipment_change"),
      ),
    )
    .orderBy(desc(progressionEvents.achievedAt))
    .limit(1);
  const detail = events[0]?.detail;
  if (!detail) return null;
  // detail format: '<prev> → <new>' — the new side is the height to beat.
  const parts = detail.split("→");
  const latest = parts[parts.length - 1]?.trim();
  return latest ?? null;
}

export function heightInches(token: string): number {
  return Number.parseFloat(token) || 0;
}

/** Guard against double-processing on retries: dedupe by (user, set, metric). */
export async function hasPrForSet(
  userId: string,
  setDbId: string,
  executor: QueryExecutor = db,
): Promise<boolean> {
  const rows = await executor
    .select({ id: prRecords.id })
    .from(prRecords)
    .where(and(eq(prRecords.userId, userId), eq(prRecords.workoutSetId, setDbId)))
    .limit(1);
  return rows.length > 0;
}

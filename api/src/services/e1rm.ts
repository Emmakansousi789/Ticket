import { round1, toDisplayWeight, type UnitPreference } from "../lib/units.js";
import { toDateKey } from "../lib/dates.js";

/**
 * Estimated one-rep max (e1RM). The Epley formula is a simple, widely-used
 * strength estimate that lets an athlete track 1RM progress from sub-maximal
 * sets without ever testing a true max:
 *
 *   e1RM = weight × (1 + reps / 30)
 *
 * This lives in the logging path (see services/timeline.ts) so every logged
 * strength set automatically computes a comparable 1RM figure — no manual math.
 *
 * The estimate is only meaningful for a loaded, performed set; anything without
 * both a positive weight and positive reps is a null estimate.
 */
export function estimateOneRepMax(
  weightKg: number | null | undefined,
  reps: number | null | undefined,
): number | null {
  if (weightKg == null || reps == null) return null;
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps)) return null;
  if (weightKg <= 0 || reps <= 0) return null;
  // Beyond ~30 reps the Epley estimate degrades into nonsense; refuse it.
  if (reps > 30) return null;
  return round1(weightKg * (1 + reps / 30));
}

/**
 * A single strength set as it comes out of the DB, with enough context to
 * compute (or fall back to the stored) e1RM and bucket it per movement.
 */
export type StrengthSetRow = {
  movementId: string | null;
  movement: string | null;
  weightKg: number | null;
  reps: number | null;
  e1rmKg: number | null;
  completedAt: Date | null;
};

export type StrengthLift = {
  movementId: string;
  movement: string;
  best: number;
  recent: number;
  count: number;
  /** Chronological e1RM attempts, converted to the display unit. */
  trend: Array<{ date: string; value: number }>;
};

/** Deterministic e1RM for a set, preferring the stored value when present. */
export function setE1rm(row: Pick<StrengthSetRow, "weightKg" | "reps" | "e1rmKg">): number | null {
  if (row.e1rmKg != null && row.e1rmKg > 0) return row.e1rmKg;
  return estimateOneRepMax(row.weightKg, row.reps);
}

/**
 * Fold raw strength sets into one entry per movement: best e1RM, most recent
 * e1RM, attempt count, and a chronological trend line (already unit-converted).
 * Pure so it is unit-testable without a DB.
 */
export function summarizeStrength(rows: StrengthSetRow[], pref: UnitPreference): StrengthLift[] {
  const byMovement = new Map<string, StrengthSetRow[]>();
  for (const r of rows) {
    if (!r.movementId) continue;
    const value = setE1rm(r);
    if (value == null) continue;
    const list = byMovement.get(r.movementId) ?? [];
    list.push(r);
    byMovement.set(r.movementId, list);
  }

  const lifts: StrengthLift[] = [];
  for (const [movementId, list] of byMovement) {
    const sorted = [...list].sort(
      (a, b) => (a.completedAt ?? new Date(0)).getTime() - (b.completedAt ?? new Date(0)).getTime(),
    );
    const values = sorted.map((r) => round1(toDisplayWeight(setE1rm(r)!, pref)));
    const best = values.reduce((a, b) => Math.max(a, b), values[0]!);
    const recent = values[values.length - 1]!;
    lifts.push({
      movementId,
      movement: sorted[0]!.movement ?? "Unknown",
      best,
      recent,
      count: values.length,
      trend: sorted.map((r, i) => ({
        date: r.completedAt ? toDateKey(r.completedAt) : `#${i + 1}`,
        value: values[i]!,
      })),
    });
  }

  return lifts.sort((a, b) => a.movement.localeCompare(b.movement));
}

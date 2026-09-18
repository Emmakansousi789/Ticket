import { and, eq } from "drizzle-orm";
import { db, type QueryExecutor } from "../db/client.js";
import { goals, type Goal } from "../db/schema.js";
import { notifyClientEvent } from "./notifications.js";
import type { ParsedNote, ParsedWorkout } from "./parser.js";

/**
 * Goal engine: auto-links new logs to a user's active goals and marks goals
 * achieved when the logged value meets the target.
 *
 * The candidate builders are PURE (no DB) so matching rules are unit-testable.
 * `applyGoalEngine` persists the current_value/status updates.
 */

export type GoalCandidate = {
  kind: "movement" | "title" | "part" | "note";
  /** Movement name / workout title / part name / "body" for notes. */
  name: string;
  metric: "weight" | "reps" | "time" | "distance";
  value: number;
  /** Source unit for kg/lb conversion (kg, lb, sec, m, reps, %). */
  unit: string;
  /** For time candidates derived from a distance set (race_time matching). */
  distanceM?: number;
  achievedAt: Date;
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Case/whitespace-insensitive compare with a light plural tolerance. */
export function namesMatch(a: string, b: string): boolean {
  const na = norm(a);
  const nb = norm(b);
  if (na === nb) return true;
  const strip = (s: string) => (s.endsWith("s") ? s.slice(0, -1) : s);
  return strip(na) === strip(nb);
}

/** "4:32" / "4:32.1" / "272" -> seconds. */
export function parseTimeToSeconds(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = s.trim();
  const mmss = t.match(/^(\d{1,3}):(\d{2})(?:\.(\d+))?$/);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const secs = Number.parseFloat(t);
  return Number.isFinite(secs) && secs > 0 ? secs : null;
}

/** Parse a distance out of a race goal name: "5K", "5 km", "half-ish", "10mi". */
export function goalDistanceMeters(name: string): number | null {
  const m = norm(name).match(
    /(\d+(?:\.\d+)?)\s*(k|km|kilometers?|kilometres?|mi|miles?|m|meters?|metres?)/,
  );
  if (!m) return null;
  const n = Number.parseFloat(m[1]!);
  const unit = m[2]!;
  if (unit.startsWith("k")) return n * 1000;
  if (unit.startsWith("mi")) return n * 1609.34;
  return n;
}

function isTimeUnit(unit: string | null): boolean {
  return /(^|\b)(secs?|seconds?|time|mm:ss|min(utes)?)(\b|$)/i.test(unit ?? "");
}

/** "Lower is better" for time-based goals (benchmark WODs, race times). */
export function isLowerBetter(goal: Pick<Goal, "type" | "targetUnit">): boolean {
  if (goal.type === "benchmark_wod" || goal.type === "race_time") return true;
  return isTimeUnit(goal.targetUnit);
}

function domainMatches(
  goal: Pick<Goal, "type" | "targetUnit">,
  metric: GoalCandidate["metric"],
): boolean {
  const unit = (goal.targetUnit ?? "").toLowerCase();
  if (goal.type === "benchmark_wod" || goal.type === "race_time") return metric === "time";
  if (goal.type === "body_comp") return metric === "weight" || metric === "distance";
  if (/(kg|lb|weight|bodyweight|%)/.test(unit)) return metric === "weight";
  if (/(reps?|count)/.test(unit)) return metric === "reps";
  if (/(dist|km|mi|meter|metre)/.test(unit)) return metric === "distance";
  return true; // unknown unit → any metric
}

function matchGoal(goal: Pick<Goal, "type" | "name" | "targetUnit">, c: GoalCandidate): boolean {
  switch (goal.type) {
    case "lift":
      return (
        c.kind === "movement" && domainMatches(goal, c.metric) && namesMatch(goal.name, c.name)
      );
    case "benchmark_wod":
      return (
        (c.kind === "title" || c.kind === "part") &&
        c.metric === "time" &&
        namesMatch(goal.name, c.name)
      );
    case "race_time": {
      const targetM = goalDistanceMeters(goal.name);
      return (
        c.kind === "movement" &&
        c.metric === "time" &&
        targetM != null &&
        c.distanceM != null &&
        Math.abs(c.distanceM - targetM) / targetM < 0.05
      );
    }
    case "body_comp":
      return c.kind === "note" && domainMatches(goal, c.metric);
    case "custom":
      return (
        (c.kind === "movement" || c.kind === "title" || c.kind === "part") &&
        namesMatch(goal.name, c.name)
      );
    default:
      return false;
  }
}

/** Convert a candidate value into the goal's target unit (kg <-> lb only). */
export function toGoalUnit(value: number, fromUnit: string, goalUnit: string | null): number {
  const fu = fromUnit.toLowerCase().replace(/s$/, "");
  const gu = (goalUnit ?? "").toLowerCase().replace(/s$/, "");
  const isKg = (u: string) => u.startsWith("kg") || u.startsWith("kilogram");
  const isLb = (u: string) => u.startsWith("lb") || u.startsWith("pound");
  if (isKg(fu) && isLb(gu)) return value * 2.20462;
  if (isLb(fu) && isKg(gu)) return value / 2.20462;
  return value;
}

export function isAchieved(
  goal: Pick<Goal, "type" | "targetUnit" | "targetValue">,
  value: number,
): boolean {
  return isLowerBetter(goal) ? value <= goal.targetValue : value >= goal.targetValue;
}

// ---------------------------------------------------------------------------
// Candidate builders (pure)
// ---------------------------------------------------------------------------

export function buildWorkoutCandidates(
  workout: ParsedWorkout,
  achievedAt = new Date(),
): GoalCandidate[] {
  const candidates: GoalCandidate[] = [];

  // Part / title time candidates (benchmark WOD matching). A part only falls
  // back to the workout title when the workout is a single-part benchmark, so a
  // multi-part WOD can't accidentally match a goal by its title.
  const singlePart = workout.parts.length === 1;
  for (const part of workout.parts) {
    const time = part.durationSeconds ?? parseTimeToSeconds(part.result);
    if (time == null) continue;
    const name = part.name ?? (singlePart ? workout.title : null);
    if (!name) continue;
    candidates.push({
      kind: part.name ? "part" : "title",
      name,
      metric: "time",
      value: time,
      unit: "sec",
      achievedAt,
    });
  }
  // A title that is itself a time (e.g. "4:32") is a time candidate too.
  const titleTime = workout.title ? parseTimeToSeconds(workout.title) : null;
  if (titleTime != null && workout.title) {
    candidates.push({
      kind: "title",
      name: workout.title,
      metric: "time",
      value: titleTime,
      unit: "sec",
      achievedAt,
    });
  }

  // Movement candidates (lift numbers, reps, distances, race-time splits).
  for (const part of workout.parts) {
    for (const set of part.sets) {
      const base = { kind: "movement" as const, name: set.movement, achievedAt };
      if (set.weightKg && set.weightKg > 0) {
        candidates.push({ ...base, metric: "weight", value: set.weightKg, unit: "kg" });
      }
      if (set.reps && set.reps > 0) {
        candidates.push({ ...base, metric: "reps", value: set.reps, unit: "reps" });
      }
      if (set.distanceM && set.distanceM > 0) {
        candidates.push({ ...base, metric: "distance", value: set.distanceM, unit: "m" });
        if (set.durationSeconds && set.durationSeconds > 0) {
          candidates.push({
            ...base,
            metric: "time",
            value: set.durationSeconds,
            unit: "sec",
            distanceM: set.distanceM,
          });
        }
      }
    }
  }
  return candidates;
}

/** Body-comp candidates from free-text notes ("weigh-in 78.4kg", "78 lb bw"). */
export function buildNoteCandidates(note: ParsedNote, achievedAt = new Date()): GoalCandidate[] {
  const candidates: GoalCandidate[] = [];
  const re = /(\d+(?:\.\d+)?)\s*(kg|kgs|kilograms?|lb|lbs|pounds?|%|percent)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(note.text)) !== null) {
    const value = Number.parseFloat(m[1]!);
    if (!Number.isFinite(value) || value <= 0) continue;
    candidates.push({
      kind: "note",
      name: "body",
      metric: "weight",
      value,
      unit: m[2]!.toLowerCase(),
      achievedAt,
    });
  }
  return candidates;
}

// ---------------------------------------------------------------------------
// Persist: auto-link candidates to active goals, update current_value, flag
// newly-achieved goals (returned so the log response can announce the hit).
// ---------------------------------------------------------------------------

export type GoalUpdate = { goalId: string; newValue: number; achieved: boolean };

/**
 * Pure per-goal decision: does any candidate improve this goal's current value,
 * and does the best value now hit the target? Exported for unit tests.
 */
export function evaluateGoal(
  goal: Pick<Goal, "id" | "type" | "name" | "targetUnit" | "targetValue" | "currentValue">,
  candidates: GoalCandidate[],
): GoalUpdate | null {
  const relevant = candidates.filter((c) => matchGoal(goal, c));
  if (relevant.length === 0) return null;

  const lower = isLowerBetter(goal);
  const better = (v: number) =>
    goal.currentValue == null || (lower ? v < goal.currentValue : v > goal.currentValue);
  const improved = relevant.filter((c) => better(c.value));
  if (improved.length === 0) return null;

  // Best value from this log session (max for higher-better, min for lower).
  const best = improved.reduce((a, b) =>
    lower ? (b.value < a.value ? b : a) : b.value > a.value ? b : a,
  );
  const newValue = toGoalUnit(best.value, best.unit, goal.targetUnit);
  return { goalId: goal.id, newValue, achieved: isAchieved(goal, newValue) };
}

export async function applyGoalEngine(
  userId: string,
  candidates: GoalCandidate[],
  executor: QueryExecutor = db,
): Promise<{ goalHits: Goal[] }> {
  const goalHits: Goal[] = [];
  if (candidates.length === 0) return { goalHits };

  const active = await executor
    .select()
    .from(goals)
    .where(and(eq(goals.userId, userId), eq(goals.status, "active")));
  if (active.length === 0) return { goalHits };

  for (const goal of active) {
    const update = evaluateGoal(goal, candidates);
    if (!update) continue;
    const [updated] = await executor
      .update(goals)
      .set({
        currentValue: update.newValue,
        status: update.achieved ? "achieved" : "active",
        updatedAt: new Date(),
      })
      .where(eq(goals.id, goal.id))
      .returning();
    if (updated && update.achieved) goalHits.push(updated);
  }

  for (const hit of goalHits) {
    notifyClientEvent(userId, {
      kind: "goal",
      message: `Goal achieved: ${hit.name}`,
    });
  }

  return { goalHits };
}

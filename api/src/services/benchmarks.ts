import { db } from "../db/client.js";
import { benchmarks, type Benchmark } from "../db/schema.js";
import { id } from "../lib/id.js";
import { parseTimeToSeconds } from "./goals.js";
import type { ParsedWorkout } from "./parser.js";
import {
  BENCHMARK_SEED,
  type BenchmarkCategory,
  type BenchmarkScoring,
} from "../data/benchmarks.js";

export type { BenchmarkCategory, BenchmarkScoring } from "../data/benchmarks.js";

const normalize = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Case/whitespace/punctuation-insensitive with a light plural tolerance. */
export function nameEq(a: string, b: string): boolean {
  const na = normalize(a);
  const nb = normalize(b);
  if (na === nb) return true;
  const strip = (s: string) => (s.endsWith("s") ? s.slice(0, -1) : s);
  return strip(na) === strip(nb);
}

/** "1RM Back Squat" / "max bench" -> the bare benchmark name. */
export function qualifierCandidates(name: string): string[] {
  const n = normalize(name);
  const stripped = n.replace(/^(1 ?rm|1 rep max|max|test|testing|today)\s+/, "");
  return stripped === n ? [n] : [n, stripped];
}

let cache: { byKey: Map<string, Benchmark>; list: Benchmark[] } | null = null;
let cacheTtl = 0;

async function load(): Promise<{ byKey: Map<string, Benchmark>; list: Benchmark[] }> {
  if (cache && Date.now() < cacheTtl) return cache;
  const list = await db.select().from(benchmarks);
  const byKey = new Map<string, Benchmark>();
  for (const b of list) {
    for (const key of qualifierCandidates(b.name)) byKey.set(key, b);
    for (const a of b.aliases as string[]) {
      for (const key of qualifierCandidates(a)) byKey.set(key, b);
    }
  }
  cache = { byKey, list };
  cacheTtl = Date.now() + 60_000;
  return cache;
}

export function invalidateBenchmarkCache(): void {
  cache = null;
}

/** Resolve a free-text benchmark name to its definition (fuzzy + aliases). */
export async function resolveBenchmarkByName(
  name: string | null | undefined,
): Promise<Benchmark | null> {
  if (!name) return null;
  const { byKey } = await load();
  for (const candidate of qualifierCandidates(name)) {
    const found = byKey.get(candidate);
    if (found) return found;
  }
  // Plural-tolerant fallback across all benchmark names.
  const { list } = await load();
  for (const b of list) {
    if (nameEq(b.name, name)) return b;
    for (const a of b.aliases as string[]) if (nameEq(a, name)) return b;
  }
  return null;
}

export async function listBenchmarks(): Promise<Benchmark[]> {
  return (await load()).list;
}

/** Seed the reference benchmark list (idempotent). */
export async function seedBenchmarks(): Promise<void> {
  const { list } = await load();
  const existing = new Set(list.map((b) => normalize(b.name)));
  const toInsert = BENCHMARK_SEED.filter((s) => !existing.has(normalize(s.name)));
  if (toInsert.length === 0) return;
  await db.insert(benchmarks).values(
    toInsert.map((s) => ({
      id: id(),
      name: s.name,
      aliases: s.aliases ?? [],
      category: s.category,
      scoringType: s.scoring,
    })),
  );
  invalidateBenchmarkCache();
}

// ---------------------------------------------------------------------------
// Pure scoring / delta / summary helpers (unit-testable)
// ---------------------------------------------------------------------------

export function scoringIsLowerBetter(scoring: BenchmarkScoring): boolean {
  return scoring === "time";
}

/** Extract the scored value from a parsed workout for the given scoring type. */
export function computeBenchmarkScore(
  workout: Pick<ParsedWorkout, "title" | "parts">,
  scoring: BenchmarkScoring,
): number | null {
  const sets = workout.parts.flatMap((p) => p.sets);
  if (scoring === "time") {
    for (const p of workout.parts) {
      const v = p.durationSeconds ?? parseTimeToSeconds(p.result);
      if (v != null) return v;
    }
    return parseTimeToSeconds(workout.title);
  }
  if (scoring === "weight") {
    return maxOf(sets.map((s) => s.weightKg));
  }
  if (scoring === "reps") {
    return maxOf(sets.map((s) => s.reps));
  }
  return maxOf(workout.parts.map((p) => p.rounds));
}

function maxOf(values: Array<number | null | undefined>): number | null {
  let max: number | null = null;
  for (const v of values) {
    if (v != null && v > 0) max = max == null ? v : Math.max(max, v);
  }
  return max;
}

/** Delta from the previous attempt: positive = improvement in either direction. */
export function computeAttemptDelta(
  scoring: BenchmarkScoring,
  previous: number,
  current: number,
): number {
  return scoringIsLowerBetter(scoring) ? previous - current : current - previous;
}

export type AttemptPoint = { value: number; date: Date };

export function summarizeAttempts(
  scoring: BenchmarkScoring,
  attempts: AttemptPoint[],
): { best: number | null; recent: number | null; count: number } {
  const count = attempts.length;
  if (count === 0) return { best: null, recent: null, count };
  const sorted = [...attempts].sort((a, b) => a.date.getTime() - b.date.getTime());
  const recent = sorted[sorted.length - 1]!.value;
  const best = sorted.reduce(
    (acc, a) =>
      scoringIsLowerBetter(scoring)
        ? a.value < acc
          ? a.value
          : acc
        : a.value > acc
          ? a.value
          : acc,
    sorted[0]!.value,
  );
  return { best, recent, count };
}

// ---------------------------------------------------------------------------
// Detection: does a parsed workout reference a known benchmark / named lift?
// ---------------------------------------------------------------------------

export type BenchmarkMatch = {
  benchmarkId: string;
  value: number;
  scoring: BenchmarkScoring;
};

export async function detectWorkoutBenchmark(
  workout: Pick<ParsedWorkout, "title" | "parts" | "benchmarkName">,
): Promise<BenchmarkMatch | null> {
  // 1. Named benchmark from the AI hint / title / part names.
  const names = [workout.benchmarkName, workout.title, ...workout.parts.map((p) => p.name)];
  for (const name of names) {
    const b = await resolveBenchmarkByName(name);
    if (!b) continue;
    const value = computeBenchmarkScore(workout, b.scoringType);
    if (value != null) return { benchmarkId: b.id, value, scoring: b.scoringType };
  }

  // 2. Named lift from the movements in the sets.
  const { list } = await load();
  for (const b of list) {
    if (b.category !== "lift") continue;
    const movementNames = workout.parts.flatMap((p) => p.sets.map((s) => s.movement));
    const matched = movementNames.some(
      (m) => nameEq(m, b.name) || (b.aliases as string[]).some((a) => nameEq(m, a)),
    );
    if (!matched) continue;
    const value = computeBenchmarkScore(workout, "weight");
    if (value != null) return { benchmarkId: b.id, value, scoring: "weight" };
  }

  return null;
}

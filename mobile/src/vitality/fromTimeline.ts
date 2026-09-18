import type { TimelineEntry } from "../api/types";
import type {
  HrvEntry,
  MacroSnapshot,
  MoodEntry,
  SleepEntry,
  StressEntry,
  VitalitySummary,
} from "./types";
import {
  summarizeHrv,
  summarizeMacros,
  summarizeMood,
  summarizeSleep,
  summarizeStress,
} from "./summary";

function numberValue(payload: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

function sourceOf(entry: TimelineEntry): SleepEntry["source"] {
  switch (entry.source) {
    case "whoop":
    case "garmin":
    case "apple_health":
    case "google_health_connect":
      return entry.source;
    default:
      return "manual";
  }
}

/**
 * Convert API timeline records into only the vitality categories that have
 * actual input data. Empty categories are intentionally omitted.
 */
export function buildVitalitySummaries(entries: TimelineEntry[]): VitalitySummary[] {
  const sleep: SleepEntry[] = [];
  const hrv: HrvEntry[] = [];
  const macros: MacroSnapshot[] = [];
  const mood: MoodEntry[] = [];
  const stress: StressEntry[] = [];

  for (const entry of entries) {
    const payload = entry.payload ?? {};
    if (entry.entryType === "sleep") {
      const hours = numberValue(payload, ["hours", "sleepHours", "durationHours"]);
      if (hours == null || hours <= 0) continue;
      sleep.push({
        id: entry.id,
        userId: "",
        date: entry.entryDate,
        hours,
        deepMinutes: numberValue(payload, ["deepMinutes"]),
        remMinutes: numberValue(payload, ["remMinutes"]),
        score: numberValue(payload, ["score", "sleepPerformance"]),
        source: sourceOf(entry),
        createdAt: entry.entryDate,
      });
      continue;
    }

    const metric = typeof payload.metric === "string" ? payload.metric : null;
    const isHrv = entry.entryType === "recovery" || metric === "hrv";
    if (isHrv) {
      // Accept either an HRV value (ms), a readiness/recovery score (0–100),
      // or both — Whoop reports score-only, Garmin reports HRV + stress.
      const hrvMs = numberValue(payload, ["hrvMs", "hrv", "rmssd"]);
      const readiness = numberValue(payload, ["readiness", "recoveryScore"]);
      if ((hrvMs == null || hrvMs <= 0) && (readiness == null || readiness < 0)) continue;
      hrv.push({
        id: entry.id,
        userId: "",
        date: entry.entryDate,
        hrvMs: hrvMs != null && hrvMs > 0 ? hrvMs : null,
        readiness,
        restingHr: numberValue(payload, ["restingHr", "restingHeartRate"]),
        source: sourceOf(entry),
        createdAt: entry.entryDate,
      });
      continue;
    }

    if (entry.entryType === "macros") {
      macros.push({
        id: entry.id,
        userId: "",
        date: entry.entryDate,
        calories: numberValue(payload, ["calories"]),
        proteinG: numberValue(payload, ["proteinG", "protein"]),
        carbsG: numberValue(payload, ["carbsG", "carbs"]),
        fatG: numberValue(payload, ["fatG", "fat"]),
        source:
          entry.source === "ai_image"
            ? "ai_image"
            : entry.source === "ai_chat"
              ? "ai_chat"
              : "manual",
        createdAt: entry.entryDate,
      });
      continue;
    }

    // Parsed mood/energy notes land as their own timeline entries (see
    // api saveNote) so they can be tracked over time.
    if (entry.entryType === "mood") {
      const score = numberValue(payload, ["score"]);
      if (score == null || score < 1 || score > 10) continue;
      mood.push({
        id: entry.id,
        userId: "",
        date: entry.entryDate,
        score,
        label: typeof payload.label === "string" ? payload.label : null,
        notes: typeof payload.text === "string" ? payload.text : null,
        source: entry.source === "ai_chat" ? "ai_chat" : "manual",
        createdAt: entry.entryDate,
      });
      continue;
    }

    // Garmin stressDetails land as `stress` timeline entries with the raw
    // Wellness API row in the payload.
    if (entry.entryType === "stress") {
      const score = numberValue(payload, ["stressAverage", "overallStress", "score"]);
      if (score == null || score < 0 || score > 100) continue;
      stress.push({
        id: entry.id,
        userId: "",
        date: entry.entryDate,
        score,
        label: stressLabel(score),
        source: sourceOf(entry),
        createdAt: entry.entryDate,
      });
    }
  }

  const summaries: VitalitySummary[] = [];
  if (sleep.length > 0) {
    summaries.push({
      category: "sleep",
      avgHours: average(sleep.map((entry) => entry.hours)),
      avgScore: averageNullable(sleep.map((entry) => entry.score)),
      latest: sleep[0] ?? null,
      trend: sleep.map((entry) => ({ date: entry.date, value: entry.hours })).reverse(),
      summary: summarizeSleep([...sleep].reverse()),
    });
  }
  if (hrv.length > 0) {
    // Trend prefers real HRV values when present, otherwise falls back to the
    // readiness score so score-only sources still chart.
    const hasHrvValues = hrv.some((entry) => entry.hrvMs != null);
    const trendValue = (entry: HrvEntry): number =>
      hasHrvValues ? (entry.hrvMs ?? 0) : (entry.readiness ?? 0);
    summaries.push({
      category: "hrv",
      latestHrv: hrv[0]!.hrvMs,
      latestReadiness: hrv[0]!.readiness,
      latest: hrv[0] ?? null,
      trend: hrv.map((entry) => ({ date: entry.date, value: trendValue(entry) })).reverse(),
      summary: summarizeHrv([...hrv].reverse()),
    });
  }
  if (macros.length > 0) {
    summaries.push({
      category: "macros",
      avgCalories: averageNullable(macros.map((entry) => entry.calories)),
      avgProtein: averageNullable(macros.map((entry) => entry.proteinG)),
      avgCarbs: averageNullable(macros.map((entry) => entry.carbsG)),
      avgFat: averageNullable(macros.map((entry) => entry.fatG)),
      latest: macros[0] ?? null,
      trend: macros
        .filter((entry) => entry.calories != null)
        .map((entry) => ({ date: entry.date, value: entry.calories! }))
        .reverse(),
      summary: summarizeMacros([...macros].reverse()),
    });
  }
  if (mood.length > 0) {
    summaries.push({
      category: "mood",
      avgScore: average(mood.map((entry) => entry.score)),
      latest: mood[0] ?? null,
      trend: mood.map((entry) => ({ date: entry.date, value: entry.score })).reverse(),
      summary: summarizeMood([...mood].reverse()),
    });
  }
  if (stress.length > 0) {
    summaries.push({
      category: "stress",
      avgScore: average(stress.map((entry) => entry.score)),
      latest: stress[0] ?? null,
      trend: stress.map((entry) => ({ date: entry.date, value: entry.score })).reverse(),
      summary: summarizeStress([...stress].reverse()),
    });
  }
  return summaries;
}

/** Garmin-style day classification from a 0–100 stress score. */
function stressLabel(score: number): string {
  if (score < 25) return "Easy day";
  if (score < 50) return "Moderate day";
  if (score < 75) return "Stressful day";
  return "Very stressful day";
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function averageNullable(values: Array<number | null>): number | null {
  const present = values.filter((value): value is number => value != null);
  return present.length > 0 ? average(present) : null;
}

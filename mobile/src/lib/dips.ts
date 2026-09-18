import type { TimelineEntry } from "../api/types";

/**
 * "Dips" detection for the daily summary card: compare today's wearable
 * metrics against the trailing 7-day average and flag meaningful drops
 * (>= 10%) so the user sees rough days at a glance without digging.
 *
 * Pure logic, unit-tested under Node — no React or device APIs here.
 */

export type DipMetric = "sleep" | "recovery" | "mood";

export type Dip = {
  metric: DipMetric;
  label: string;
  today: number;
  avg: number;
  /** Percentage drop vs the trailing average, e.g. 18.4 (for 18.4%). */
  pctDrop: number;
};

/** Minimum prior days with data before a dip is meaningful (noise guard). */
const MIN_HISTORY_DAYS = 3;
/** A drop must be at least this fraction (0.1 = 10%) of the trailing average. */
const DROP_THRESHOLD = 0.1;
const DAY_MS = 86_400_000;

function numberOf(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Extract the metric's value from a health entry payload (provider-varying keys). */
function metricValue(entryType: string, payload: Record<string, unknown>): number | null {
  if (entryType === "sleep") {
    // Sleep score first (0-100); fall back to hours for providers without a score.
    return (
      numberOf(payload.score) ??
      numberOf(payload.sleepPerformance) ??
      numberOf(payload.hours) ??
      numberOf(payload.sleepHours)
    );
  }
  if (entryType === "recovery") {
    return (
      numberOf(payload.recoveryScore) ?? numberOf(payload.readiness) ?? numberOf(payload.hrvMs)
    );
  }
  if (entryType === "mood") {
    return numberOf(payload.score);
  }
  return null;
}

function shiftDay(key: string, delta: number): string {
  return dayKey(new Date(new Date(`${key}T00:00:00Z`).getTime() + delta * DAY_MS));
}

/**
 * Compute dips for today across tracked metrics. Only metrics where today has
 * a value AND at least MIN_HISTORY_DAYS prior days exist are considered.
 */
export function computeDips(entries: TimelineEntry[], today: string): Dip[] {
  const byType = new Map<string, Map<string, number>>();

  for (const e of entries) {
    if (e.entryType !== "sleep" && e.entryType !== "recovery" && e.entryType !== "mood") continue;
    const value = metricValue(e.entryType, e.payload ?? {});
    if (value == null) continue;
    // Multiple entries per day (e.g. a nap + night sleep): keep the max —
    // the day's best representative reading.
    const days = byType.get(e.entryType) ?? new Map<string, number>();
    days.set(e.entryDate, Math.max(days.get(e.entryDate) ?? 0, value));
    byType.set(e.entryType, days);
  }

  const dips: Dip[] = [];
  const definitions: Array<{ metric: DipMetric; type: string; label: string }> = [
    { metric: "sleep", type: "sleep", label: "Sleep" },
    { metric: "recovery", type: "recovery", label: "Recovery" },
    { metric: "mood", type: "mood", label: "Mood" },
  ];

  for (const { metric, type, label } of definitions) {
    const days = byType.get(type);
    if (!days) continue;

    const todayValue = days.get(today);
    if (todayValue == null) continue;

    const prior: number[] = [];
    for (let i = 1; i <= 7 && prior.length < 30; i++) {
      const v = days.get(shiftDay(today, -i));
      if (v != null) prior.push(v);
    }
    if (prior.length < MIN_HISTORY_DAYS) continue;

    const avg = prior.reduce((a, b) => a + b, 0) / prior.length;
    if (avg <= 0) continue;

    const pctDrop = ((avg - todayValue) / avg) * 100;
    if (pctDrop >= DROP_THRESHOLD * 100) {
      dips.push({ metric, label, today: todayValue, avg, pctDrop });
    }
  }

  return dips;
}

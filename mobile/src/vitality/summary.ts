/**
 * Notebook Note generator — takes the last 3 days of health/recovery data
 * and produces a one-sentence, human-readable summary styled as a margin note.
 */

import type { HrvEntry, MacroSnapshot, MoodEntry, SleepEntry, StressEntry } from "./types";

type SleepTrend = { date: string; hours: number }[];
type HrvTrend = { date: string; hrvMs: number }[];
type MacroTrend = { date: string; calories: number | null }[];
type MoodTrend = { date: string; score: number }[];

function trendDirection(values: number[]): "up" | "down" | "flat" {
  if (values.length < 2) return "flat";
  const first = values[0]!;
  const last = values[values.length - 1]!;
  const delta = last - first;
  const threshold = Math.abs(first) * 0.05 || 1;
  if (delta > threshold) return "up";
  if (delta < -threshold) return "down";
  return "flat";
}

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function fmtHours(h: number): string {
  const hrs = Math.floor(h);
  const mins = Math.round((h - hrs) * 60);
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

/**
 * Generate a one-sentence summary for sleep data over the last 3 days.
 */
export function summarizeSleep(entries: SleepEntry[]): string | null {
  if (entries.length === 0) return null;
  const hours = entries.map((e) => e.hours);
  const direction = trendDirection(hours);
  const mean = avg(hours);

  if (entries.length === 1) {
    return `Last night you logged ${fmtHours(mean)} of sleep.`;
  }

  if (direction === "up") {
    return `Your sleep has been trending up\u2014great work.`;
  }
  if (direction === "down") {
    return `Your sleep has dipped over the last few days\u2014worth prioritizing recovery.`;
  }
  return `Your sleep has been steady at around ${fmtHours(mean)} per night.`;
}

/**
 * Generate a one-sentence summary for HRV/recovery over the last 3 days.
 */
export function summarizeHrv(entries: HrvEntry[]): string | null {
  if (entries.length === 0) return null;
  const hrvs = entries.map((e) => e.hrvMs).filter((v): v is number => v != null);
  const direction = hrvs.length >= 2 ? trendDirection(hrvs) : "flat";
  const latest = entries[entries.length - 1]!;

  if (entries.length === 1) {
    if (latest.readiness != null) {
      return `Recovery readiness is at ${latest.readiness}% today.`;
    }
    return latest.hrvMs != null ? `HRV is ${Math.round(latest.hrvMs)}ms today.` : null;
  }

  // Score-only source (no HRV values): narrate readiness instead of HRV.
  if (hrvs.length < 2) {
    if (latest.readiness != null) {
      return `Recovery readiness is at ${latest.readiness}% today.`;
    }
    return `Recovery is holding steady.`;
  }

  if (direction === "up") {
    return `Your HRV is climbing\u2014your body is adapting well.`;
  }
  if (direction === "down") {
    return `HRV has dropped lately\u2014consider an easier session today.`;
  }
  return `Recovery is holding steady.`;
}

/**
 * Generate a one-sentence summary for macros over the last 3 days.
 */
export function summarizeMacros(entries: MacroSnapshot[]): string | null {
  const withCals = entries.filter((e) => e.calories != null);
  if (withCals.length === 0) return null;

  const cals = withCals.map((e) => e.calories!);
  const mean = avg(cals);
  const proteins = withCals.filter((e) => e.proteinG != null).map((e) => e.proteinG!);
  const avgProtein = proteins.length > 0 ? avg(proteins) : null;

  if (withCals.length === 1) {
    return `You logged ${Math.round(mean)} cal today.`;
  }

  const direction = trendDirection(cals);
  const proteinNote = avgProtein != null ? ` averaging ${Math.round(avgProtein)}g protein` : "";

  if (direction === "up") {
    return `Calories have been climbing${proteinNote}\u2014make sure it matches your training load.`;
  }
  if (direction === "down") {
    return `Intake has dropped${proteinNote}\u2014fueling matters on hard training days.`;
  }
  return `Nutrition has been consistent at around ${Math.round(mean)} cal/day${proteinNote}.`;
}

/**
 * Generate a one-sentence summary for stress over the last 3 days.
 * Stress is inverted vs. the other metrics: lower is better, so "up" trends
 * read as warnings and "down" trends as wins.
 */
export function summarizeStress(entries: StressEntry[]): string | null {
  if (entries.length === 0) return null;
  const scores = entries.map((e) => e.score);
  const direction = trendDirection(scores);
  const mean = avg(scores);

  if (entries.length === 1) {
    const latest = entries[entries.length - 1]!;
    return latest.label
      ? `${latest.label} today (stress ${Math.round(latest.score)}).`
      : `Stress is ${Math.round(latest.score)}/100 today.`;
  }

  if (direction === "down") {
    return `Stress is easing off\u2014your week is calming down.`;
  }
  if (direction === "up") {
    return `Stress has been climbing\u2014consider backing off the intensity.`;
  }
  if (mean >= 60) {
    return `It\u2019s been a stressful stretch\u2014recovery matters most right now.`;
  }
  return `Stress has been manageable, averaging ${Math.round(mean)}/100.`;
}

/**
 * Generate a one-sentence summary for mood over the last 3 days.
 */
export function summarizeMood(entries: MoodEntry[]): string | null {
  if (entries.length === 0) return null;
  const scores = entries.map((e) => e.score);
  const direction = trendDirection(scores);
  const mean = avg(scores);

  if (entries.length === 1) {
    const latest = entries[entries.length - 1]!;
    return latest.label
      ? `You\u2019re feeling "${latest.label}" today.`
      : `Mood is ${Math.round(mean)}/10 today.`;
  }

  if (direction === "up") {
    return `Your mood has been lifting\u2014keep that momentum.`;
  }
  if (direction === "down") {
    return `Mood has dipped\u2014might be a good day for easy training and good food.`;
  }
  if (mean >= 7) {
    return `You\u2019ve been feeling great all week.`;
  }
  if (mean <= 4) {
    return `It\u2019s been a tough stretch\u2014prioritize sleep and recovery.`;
  }
  return `Mood has been steady at ${Math.round(mean)}/10.`;
}

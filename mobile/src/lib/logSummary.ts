import type { ParsedEntry } from "../api/types";

/**
 * Short, human summaries of a just-saved entry — used by the undo toast
 * ("Logged 5×225 lb · Undo") and the input placeholder prefill. Pure so the
 * formatting is unit-tested.
 */

// LB_PER_KG lives in ./units so the display factor cannot drift from the
// conversion factor the rest of the app uses.
import { LB_PER_KG } from "./units";

function displayWeight(kg: number, unitPreference: "metric" | "imperial"): [number, string] {
  if (unitPreference === "imperial") return [Math.round(kg * LB_PER_KG), "lb"];
  return [Math.round(kg), "kg"];
}

/** "Back squat · 5×225 lb" for one set; null when there is nothing to show. */
export function formatSetLine(
  set: { movement: string; reps: number | null; weightKg: number | null },
  unitPreference: "metric" | "imperial" = "imperial",
): string | null {
  const movement = set.movement.trim();
  const reps = typeof set.reps === "number" && set.reps > 0 ? set.reps : null;
  const weightKg = typeof set.weightKg === "number" && set.weightKg > 0 ? set.weightKg : null;

  if (weightKg != null && reps != null) {
    const [value, unit] = displayWeight(weightKg, unitPreference);
    return `${movement} · ${reps}×${value} ${unit}`.trim();
  }
  if (reps != null) return `${movement} · ${reps} reps`.trim();
  if (weightKg != null) {
    const [value, unit] = displayWeight(weightKg, unitPreference);
    return `${movement} · ${value} ${unit}`;
  }
  return movement || null;
}

/** The most representative set of a workout entry (first movement logged). */
export function firstSetLine(
  entry: ParsedEntry,
  unitPreference: "metric" | "imperial" = "imperial",
): string | null {
  if (entry.entryType !== "workout") return null;
  for (const part of entry.parts) {
    for (const set of part.sets) {
      const line = formatSetLine(set, unitPreference);
      if (line) return line;
    }
  }
  return null;
}

/** "Logged Back squat · 5×225 lb" — the undo-toast / confirmation label. */
export function describeLoggedEntry(
  entry: ParsedEntry,
  unitPreference: "metric" | "imperial" = "imperial",
): string {
  const setLine = firstSetLine(entry, unitPreference);
  if (setLine) return `Logged ${setLine}`;
  if (entry.entryType === "workout") return `Logged ${entry.title ?? "workout"}`;
  if (entry.entryType === "macros") return "Logged macros";
  return "Logged note";
}

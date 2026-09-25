/**
 * Client-side unit conversions. Storage is ALWAYS canonical (weights in kg,
 * distances in m, heights in cm) — the app converts only for display and for
 * reading unit-less input ("back squat 225"). Mirrors api/src/lib/units.ts;
 * keep the constants in sync.
 */

export type UnitPreference = "metric" | "imperial";

export const KG_PER_LB = 0.453_592_37;
export const LB_PER_KG = 1 / KG_PER_LB;

/** Convert canonical kg into the display unit for the preference. */
export function toDisplayWeight(kg: number, pref: UnitPreference): number {
  return pref === "imperial" ? kg * LB_PER_KG : kg;
}

/** Convert a display-unit weight back to canonical kg (for inputs). */
export function toKg(value: number, pref: UnitPreference): number {
  return pref === "imperial" ? value * KG_PER_LB : value;
}

export function weightUnit(pref: UnitPreference): "kg" | "lb" {
  return pref === "imperial" ? "lb" : "kg";
}

/**
 * Format a canonical kg weight for display: pounds round to the nearest whole
 * pound (barbell convention), kg to one decimal with trailing zeros trimmed.
 */
export function formatWeight(kg: number, pref: UnitPreference): string {
  if (pref === "imperial") return `${Math.round(kg * LB_PER_KG)} lb`;
  return `${Number(kg.toFixed(1))} kg`;
}


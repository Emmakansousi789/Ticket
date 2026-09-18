/**
 * Unit-preference conversions. The database is always canonical — weights in
 * kg, distances in meters, heights in cm — and this module is the single place
 * that converts to a user's preferred display units (Imperial) for the stats,
 * Ask, and parse services.
 */

export type UnitPreference = "metric" | "imperial";

export const KG_PER_LB = 0.45359237;
export const LB_PER_KG = 1 / KG_PER_LB;
export const M_PER_MI = 1609.344;
export const M_PER_FT = 0.3048;
export const CM_PER_IN = 2.54;

export function kgToLb(kg: number): number {
  return kg * LB_PER_KG;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

export function mToMi(m: number): number {
  return m / M_PER_MI;
}

export function miToM(mi: number): number {
  return mi * M_PER_MI;
}

export function mToFt(m: number): number {
  return m / M_PER_FT;
}

export function cmToIn(cm: number): number {
  return cm / CM_PER_IN;
}

/** Weight label for a preference. */
export function weightUnit(pref: UnitPreference): "kg" | "lb" {
  return pref === "imperial" ? "lb" : "kg";
}

/** Distance label for a preference. */
export function distanceUnit(pref: UnitPreference): "m" | "mi" {
  return pref === "imperial" ? "mi" : "m";
}

/** Height label for a preference. */
export function heightUnit(pref: UnitPreference): "cm" | "in" {
  return pref === "imperial" ? "in" : "cm";
}

/** Convert a canonical kg value into the display unit for the preference. */
export function toDisplayWeight(kg: number, pref: UnitPreference): number {
  return pref === "imperial" ? kgToLb(kg) : kg;
}

/** Convert a canonical meters value into the display unit for the preference. */
export function toDisplayDistance(m: number, pref: UnitPreference): number {
  return pref === "imperial" ? mToMi(m) : m;
}

/** Convert a canonical cm height into the display unit for the preference. */
export function toDisplayHeight(cm: number, pref: UnitPreference): number {
  return pref === "imperial" ? cmToIn(cm) : cm;
}

/** Round to one decimal place (display niceness). */
export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

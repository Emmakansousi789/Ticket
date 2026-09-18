import type { StorageLike } from "./walkthrough";
import type { VitalityCategory } from "../vitality/types";

const VITALITY_PINNED_KEY = "ticket.vitality_pinned";
const VITALITY_HIDDEN_KEY = "ticket.vitality_hidden";

/** Default: all categories pinned and visible. */
const ALL_CATEGORIES: VitalityCategory[] = ["sleep", "hrv", "macros", "mood"];

export async function getVitalityPinned(storage: StorageLike): Promise<VitalityCategory[]> {
  const raw = await storage.getItem(VITALITY_PINNED_KEY);
  if (!raw) return [...ALL_CATEGORIES];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) return parsed as VitalityCategory[];
  } catch {
    // corrupt — reset
  }
  return [...ALL_CATEGORIES];
}

export async function setVitalityPinned(
  storage: StorageLike,
  pinned: VitalityCategory[],
): Promise<void> {
  await storage.setItem(VITALITY_PINNED_KEY, JSON.stringify(pinned));
}

export async function getVitalityHidden(storage: StorageLike): Promise<VitalityCategory[]> {
  const raw = await storage.getItem(VITALITY_HIDDEN_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) return parsed as VitalityCategory[];
  } catch {
    // corrupt — reset
  }
  return [];
}

export async function setVitalityHidden(
  storage: StorageLike,
  hidden: VitalityCategory[],
): Promise<void> {
  await storage.setItem(VITALITY_HIDDEN_KEY, JSON.stringify(hidden));
}

export { ALL_CATEGORIES };

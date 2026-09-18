import type { Pr } from "../api/types";

/**
 * Timeline entry types produced by wearable/health syncs. Mirrors
 * api/src/lib/healthTypes.ts so client category mapping and API filters agree.
 */
export const HEALTH_TYPES: readonly string[] = [
  "sleep",
  "recovery",
  "strain",
  "stress",
  "activity",
];

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

export function formatPr(pr: Pr): string {
  if (pr.metric === "time") return formatDuration(pr.value);
  if (pr.metric === "weight") return `${pr.value} ${pr.unit ?? "kg"}`;
  if (pr.metric === "distance") return `${pr.value} ${pr.unit ?? "m"}`;
  return `${pr.value} ${pr.metric}`;
}

/**
 * Timeline entry types produced by wearable/health syncs. Kept in one place so
 * the API query filters, RAG context builder, and mobile category mapping all
 * agree on what counts as a "health" entry.
 */
export const HEALTH_ENTRY_TYPES = ["sleep", "recovery", "strain", "stress", "activity"] as const;

export type HealthEntryType = (typeof HEALTH_ENTRY_TYPES)[number];

export function isHealthEntryType(entryType: string): entryType is HealthEntryType {
  return (HEALTH_ENTRY_TYPES as readonly string[]).includes(entryType);
}

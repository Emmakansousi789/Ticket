/**
 * Normalize any thrown value into a user-presentable message.
 *
 * The `err instanceof Error ? err.message : fallback` pattern was duplicated
 * across screens and services; this is the single shared implementation.
 */
export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

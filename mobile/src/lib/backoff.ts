/**
 * Exponential backoff with jitter, used by the offline retry queue so a
 * fleet of failed writes doesn't hammer the API in lockstep. Pure and
 * deterministic-ish (jitter is random but bounded) so it is unit-testable.
 */

export function backoffDelay(
  attempt: number,
  baseMs = 1000,
  maxMs = 60_000,
  jitterRatio = 0.3,
): number {
  const n = Math.max(1, Math.floor(attempt));
  const exp = Math.min(maxMs, baseMs * 2 ** (n - 1));
  const spread = exp * jitterRatio;
  const jitter = (Math.random() - 0.5) * 2 * spread;
  return Math.round(Math.max(0, exp + jitter));
}

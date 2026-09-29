/**
 * API base URL resolution.
 *
 * `EXPO_PUBLIC_API_URL` (set per build profile in eas.json) wins; the literal
 * value "local" — or an unset/blank variable — falls back to the per-platform
 * localhost used for local development only.
 */

/** Sentinel meaning "use the local dev API", not a real hostname. */
export const LOCAL_API_SENTINEL = "local";

/** True when the variable does not point anywhere in particular. */
function isUnset(configured: string | undefined): boolean {
  const trimmed = configured?.trim();
  return !trimmed || trimmed === LOCAL_API_SENTINEL;
}

export function resolveApiUrl(configured: string | undefined, localUrl: string): string {
  return isUnset(configured) ? localUrl : (configured as string).trim();
}

/**
 * A build whose API URL is unset silently talks to localhost, which looks like
 * a dead app on a real device. Every EAS profile sets the variable explicitly,
 * so an unset value is a misconfiguration worth saying out loud.
 */
export function missingApiUrlWarning(configured: string | undefined): string | null {
  if (!isUnset(configured)) return null;
  return (
    "EXPO_PUBLIC_API_URL is not set, so requests go to the local dev API. " +
    "Set it per build profile in eas.json (production: https://ticket-api-phi.vercel.app/api)."
  );
}

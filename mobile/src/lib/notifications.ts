/**
 * Pure decision logic for automated nudges: which clients need an inactivity
 * check-in, and whether the weekly summary is due. No device APIs here so it
 * is unit-testable under Node; the device binding (expo-notifications) lives
 * in `notifications/service.ts`.
 */

export type InactivityNudge = {
  clientId: string;
  name: string;
  daysInactive: number;
  lastLoggedAt: string | null;
};

const DAY_MS = 86_400_000;

/** Whole days since an ISO timestamp; Infinity when never logged / unparseable. */
export function daysSince(iso: string | null, now: Date = new Date()): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return Number.POSITIVE_INFINITY;
  return Math.floor((now.getTime() - t) / DAY_MS);
}

/** Clients inactive for at least `thresholdDays` (never-logged counts as inactive). */
export function inactivityNudges(
  clients: Array<{ id: string; name: string; lastLoggedAt: string | null }>,
  thresholdDays = 3,
  now: Date = new Date(),
): InactivityNudge[] {
  return clients
    .map((c) => ({
      clientId: c.id,
      name: c.name,
      daysInactive: daysSince(c.lastLoggedAt, now),
      lastLoggedAt: c.lastLoggedAt,
    }))
    .filter((c) => c.daysInactive >= thresholdDays);
}

/**
 * Return only nudges for a new inactivity episode. A client is considered the
 * same episode while its last-log timestamp is unchanged; a new log starts a
 * fresh episode, even if the client becomes inactive again later.
 */
export function newInactivityNudges(
  nudges: InactivityNudge[],
  previous: Record<string, string | null>,
): InactivityNudge[] {
  return nudges.filter(
    (nudge) => !(nudge.clientId in previous) || previous[nudge.clientId] !== nudge.lastLoggedAt,
  );
}

/** True when enough days have elapsed since the last weekly summary ping. */
export function weeklySummaryDue(
  lastSentAt: string | null,
  now: Date = new Date(),
  intervalDays = 7,
): boolean {
  if (!lastSentAt) return true;
  return daysSince(lastSentAt, now) >= intervalDays;
}

export function checkInMessage(name: string, daysInactive: number): string {
  if (daysInactive === Number.POSITIVE_INFINITY) {
    return `${name} hasn't logged anything yet — reach out and see how they're doing.`;
  }
  const unit = daysInactive === 1 ? "day" : "days";
  return `${name} hasn't logged in ${daysInactive} ${unit} — send a check-in.`;
}

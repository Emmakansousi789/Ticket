import { z } from "zod";

/**
 * Notification preference contract shared by the API and the mobile client.
 * All proactive notification controls derive from this single object so the
 * user has one predictable place (Account Settings) to prevent burnout.
 */

export const NOTIFICATION_FREQUENCIES = ["off", "weekly", "daily"] as const;
export type NotificationFrequency = (typeof NOTIFICATION_FREQUENCIES)[number];

export const notificationPrefsSchema = z.object({
  /** Coach check-in nudges when a client hasn't logged in a while. */
  inactivityNudges: z.boolean().optional(),
  /** Recurring weekly training recap ping. */
  weeklySummary: z.boolean().optional(),
  /** How often proactive pings may fire (independent of the toggles). */
  frequency: z.enum(NOTIFICATION_FREQUENCIES).optional(),
});
export type NotificationPrefsInput = z.infer<typeof notificationPrefsSchema>;

export type NotificationPrefs = {
  inactivityNudges: boolean;
  weeklySummary: boolean;
  frequency: NotificationFrequency;
};

/** Defaults applied when the user has never saved prefs (or a field is absent). */
export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  inactivityNudges: true,
  weeklySummary: true,
  frequency: "weekly",
};

/**
 * Merge stored (possibly partial/null) prefs onto the defaults. Returns the
 * full shape so clients and schedulers never deal with nulls.
 */
export function normalizeNotificationPrefs(stored: unknown): NotificationPrefs {
  if (stored == null || typeof stored !== "object") return DEFAULT_NOTIFICATION_PREFS;
  const raw = stored as Partial<NotificationPrefsInput>;
  return {
    inactivityNudges: raw.inactivityNudges ?? DEFAULT_NOTIFICATION_PREFS.inactivityNudges,
    weeklySummary: raw.weeklySummary ?? DEFAULT_NOTIFICATION_PREFS.weeklySummary,
    frequency: raw.frequency ?? DEFAULT_NOTIFICATION_PREFS.frequency,
  };
}

type NotificationKind = "inactivity" | "weekly";

/**
 * Central gate: decides whether a proactive notification of `kind` may fire
 * for this user. Frequency "off" silences everything; the weekly summary
 * also requires both its toggle and a non-off frequency, and only fires on
 * "weekly" cadence (daily frequency is for nudges).
 */
export function shouldNotify(prefs: NotificationPrefs, kind: NotificationKind): boolean {
  if (prefs.frequency === "off") return false;
  if (kind === "inactivity") return prefs.inactivityNudges;
  // weekly summary
  return prefs.weeklySummary && prefs.frequency === "weekly";
}

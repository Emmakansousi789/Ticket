import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "../api/client";
import type { NotificationPrefs } from "../api/types";
import { checkInMessage, inactivityNudges } from "../lib/notifications";

/**
 * Device binding for automated nudges. The pure decision logic lives in
 * `lib/notifications.ts`; this module owns the expo-notifications wiring:
 * foreground handler, permissions, the Android channel, and scheduling local
 * notifications for coach check-ins and the weekly summary.
 *
 * Every proactive scheduler is gated by the user's notification preferences
 * (Account Settings → Notifications) — the single place notification burnout
 * is prevented. When prefs cannot be fetched, defaults apply (opt-out model).
 *
 * Note: these are local notifications (no push server required). A future
 * server-side push layer can reuse the same content/title contract.
 */

/** Fetch the user's prefs; fall back to defaults on any failure. */
export async function loadNotificationPrefs(): Promise<NotificationPrefs> {
  const fallback: NotificationPrefs = {
    inactivityNudges: true,
    weeklySummary: true,
    frequency: "weekly",
  };
  try {
    const res = await api<{ prefs: NotificationPrefs }>("/account/notification-prefs");
    return res.prefs ?? fallback;
  } catch {
    return fallback;
  }
}

/** Mirror of the server-side gate (services/notificationPrefs.ts). */
export function shouldNotify(prefs: NotificationPrefs, kind: "inactivity" | "weekly"): boolean {
  if (prefs.frequency === "off") return false;
  if (kind === "inactivity") return prefs.inactivityNudges;
  return prefs.weeklySummary && prefs.frequency === "weekly";
}

export function configureNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureNotificationPermissions(): Promise<boolean> {
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "default",
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === "granted";
  } catch {
    return false;
  }
}

/**
 * Register this device's Expo push token with the API so server-side push
 * (client PR / goal events → coach's devices) can reach this install. Runs
 * once per sign-in; a no-op when permissions were declined or in environments
 * without a push-capable build (e.g. Expo Go on iOS).
 */
export async function registerPushTokenWithServer(): Promise<void> {
  try {
    const granted = await ensureNotificationPermissions();
    if (!granted) return;
    const token = (await Notifications.getDevicePushTokenAsync()).data as string;
    if (!token) return;
    await api("/account/push-token", { method: "POST", body: { token } });
  } catch {
    // Best-effort: Expo Go and simulators without push credentials throw here.
  }
}

/** Schedule a one-shot check-in nudge for a single inactive client. */
export async function scheduleInactivityNudge(name: string, daysInactive: number): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Client check-in",
        body: checkInMessage(name, daysInactive),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 5,
        repeats: false,
      },
    });
  } catch {
    // scheduling is best-effort; never block the caller
  }
}

/**
 * Schedule nudges for every inactive client on a coach's roster. Gated by the
 * inactivity-nudge toggle and the frequency setting; no-ops when disabled.
 */
export async function scheduleCoachNudges(
  clients: Array<{ id: string; name: string; lastLoggedAt: string | null }>,
  thresholdDays = 3,
): Promise<void> {
  const prefs = await loadNotificationPrefs();
  if (!shouldNotify(prefs, "inactivity")) return;
  const granted = await ensureNotificationPermissions();
  if (!granted) return;
  const nudges = inactivityNudges(clients, thresholdDays);
  for (const n of nudges) {
    await scheduleInactivityNudge(n.name, n.daysInactive);
  }
}

/**
 * Recurring weekly summary ping (Sunday 9am local time). Gated by the
 * weekly-summary toggle and a "weekly" frequency; no-ops when disabled.
 */
export async function scheduleWeeklySummary(): Promise<void> {
  const prefs = await loadNotificationPrefs();
  if (!shouldNotify(prefs, "weekly")) return;
  const granted = await ensureNotificationPermissions();
  if (!granted) return;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Weekly summary ready",
        body: "Your athletes' training recap is ready — open Ticket to review progress and compliance.",
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: 1, // 1 = Sunday
        hour: 9,
        minute: 0,
      },
    });
  } catch {
    // best-effort
  }
}

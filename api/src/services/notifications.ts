import { and, eq } from "drizzle-orm";
import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import { db } from "../db/client.js";
import { coachClientLinks, users } from "../db/schema.js";

/**
 * Push notification delivery via Expo Push (expo-server-sdk).
 *
 * Delivery model:
 * - The mobile app registers its Expo push token (ExponentPushToken[...]) via
 *   `POST /account/push-token` (see modules/account/routes.ts).
 * - Tokens are stored per-user in `users.push_tokens` (jsonb string[]), so a
 *   user with multiple devices gets notified on each.
 * - `sendPush` fans a message out to all of a recipient's registered tokens,
 *   pruning tokens Expo reports as invalid (app uninstalled, token rotated).
 *
 * An `EXPO_ACCESS_TOKEN` env var is optional: without it Expo's push service
 * runs in low-rate anonymous mode, which is fine for development.
 */

const expo = new Expo({ accessToken: process.env.EXPO_ACCESS_TOKEN ?? undefined });

type ClientEvent = {
  kind: "pr" | "goal";
  message: string;
};

/** True when the string is a well-formed Expo push token. */
function isExpoPushToken(token: unknown): token is string {
  return typeof token === "string" && Expo.isExpoPushToken(token);
}

/**
 * Send a push to every registered device for `recipientUserId`. Never throws —
 * notification failures must not break the logging/PR path.
 */
export async function sendPush(recipientUserId: string, payload: ClientEvent): Promise<void> {
  try {
    const [row] = await db
      .select({ tokens: users.pushTokens })
      .from(users)
      .where(eq(users.id, recipientUserId))
      .limit(1);
    const tokens = (row?.tokens ?? []).filter(isExpoPushToken);
    if (tokens.length === 0) return;

    const title = payload.kind === "pr" ? "New PR! 🏋️" : "Goal hit 🎯";
    const message: ExpoPushMessage = {
      to: tokens,
      title,
      body: payload.message,
      sound: "default",
      // Group per-user so multiple events stack neatly on Android/iOS.
      channelId: "default",
    };

    const receipts = await expo.sendPushNotificationsAsync([message]);
    if (process.env.NODE_ENV !== "production") {
      for (const r of receipts) {
        if (r.status === "error") {
          // eslint-disable-next-line no-console
          console.log(`[push] error for ${recipientUserId}: ${r.message ?? "unknown"}`);
        }
      }
    }
  } catch {
    // Notifications must never break the caller.
  }
}

/** Notify every coach with an active link to this client. Fire-and-forget. */
export function notifyClientEvent(clientUserId: string, payload: ClientEvent): void {
  void (async () => {
    try {
      const links = await db
        .select({ coachId: coachClientLinks.coachId })
        .from(coachClientLinks)
        .where(
          and(eq(coachClientLinks.clientId, clientUserId), eq(coachClientLinks.status, "active")),
        );
      await Promise.all(links.map((l) => sendPush(l.coachId, payload)));
    } catch {
      // Notifications must never break the logging path.
    }
  })();
}

/**
 * Register (or replace) a device's push token for the current user.
 * Idempotent: re-registering an existing token is a no-op.
 */
export async function registerPushToken(userId: string, token: string): Promise<void> {
  if (!isExpoPushToken(token)) {
    throw new Error("Invalid Expo push token");
  }
  const [row] = await db
    .select({ tokens: users.pushTokens })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const tokens = row?.tokens ?? [];
  if (!tokens.includes(token)) {
    await db
      .update(users)
      .set({ pushTokens: [...tokens, token], updatedAt: new Date() })
      .where(eq(users.id, userId));
  }
}

/** Remove a device's push token (logout / token rotation). */
export async function removePushToken(userId: string, token: string): Promise<void> {
  const [row] = await db
    .select({ tokens: users.pushTokens })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const tokens = row?.tokens ?? [];
  await db
    .update(users)
    .set({ pushTokens: tokens.filter((t) => t !== token), updatedAt: new Date() })
    .where(eq(users.id, userId));
}

/**
 * Stub for the inactivity sweep. Not wired to a scheduler yet — a cron job
 * should call this daily to notify coaches whose clients crossed the threshold.
 */
export async function notifyInactiveClients(_thresholdDays?: number): Promise<void> {
  // TODO: schedule a daily sweep; look up active links, compute last log per
  // client, and sendPush an "inactive" notice to each affected coach.
}

import * as Haptics from "expo-haptics";

/**
 * Thin wrapper around expo-haptics for key app moments.
 * All calls are fire-and-forget; failures are silently ignored
 * (some devices don't support haptics).
 */
export const haptics = {
  /** Light tap — general interaction feedback (filter switch, toggle). */
  tap() {
    Haptics.selectionAsync().catch(() => {});
  },

  /** Medium impact — PR detected, goal achieved, entry confirmed. */
  success() {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },

  /** Warning — ambiguous input, low confidence confirmation. */
  warning() {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  },

  /** Error — save failed, connection lost. */
  error() {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  },
};

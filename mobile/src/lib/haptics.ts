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

  /**
   * A set (or rep) was logged — a single light impact, distinct from the
   * PR pattern so normal training feels different from a milestone.
   */
  setLogged() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  },

  /**
   * A PR was hit — a quick double-tap followed by the success notification,
   * so a personal record feels distinct from a normal log.
   */
  pr() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setTimeout(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }, 110);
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

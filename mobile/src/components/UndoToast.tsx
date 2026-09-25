import React, { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, palette, radius, shadows, spacing, type as typeScale } from "../theme";

/**
 * Quick undo toast shown after a log is saved: "Logged 5×225 · Undo".
 * Slides up, auto-dismisses after ~4s, and can be tapped to undo immediately.
 * Rendered inline above the input bar (no absolute overlay) so it never
 * covers the keyboard or the tab bar.
 */
export function UndoToast({
  label,
  onUndo,
  onDismissed,
  durationMs = 4200,
}: {
  /** Toast text, e.g. "Logged Back squat · 5×225 lb". Null hides the toast. */
  label: string | null;
  onUndo: () => void;
  onDismissed: () => void;
  durationMs?: number;
}) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!label) return;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    const timer = setTimeout(() => {
      Animated.timing(anim, {
        toValue: 0,
        duration: 220,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) onDismissed();
      });
    }, durationMs);
    return () => clearTimeout(timer);
  }, [label, anim, durationMs, onDismissed]);

  if (!label) return null;

  return (
    <Animated.View
      style={[
        styles.wrap,
        shadows.floating,
        {
          opacity: anim,
          transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
          ],
        },
      ]}
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      <Pressable
        onPress={() => {
          onUndo();
          onDismissed();
        }}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Undo: ${label}`}
        style={({ pressed }) => [styles.undo, pressed && { opacity: 0.7 }]}
      >
        <Text style={styles.undoText}>Undo</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.text,
  },
  label: {
    flex: 1,
    color: colors.bg,
    fontSize: typeScale.small,
    fontWeight: "600",
  },
  undo: { paddingVertical: 2, paddingHorizontal: 4 },
  undoText: {
    color: palette.rustLight,
    fontSize: typeScale.small,
    fontWeight: "800",
  },
});

import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { streakTier } from "../lib/streak";
import { colors, radius, spacing, type as typeScale } from "../theme";

/** Milestone palette: gray → gold (7d) → rust (30d) → deep rust (100d). */
const TIER_COLORS = {
  none: colors.muted,
  week: colors.gold,
  month: colors.accent,
  century: colors.accentDeep,
} as const;

/**
 * Compact logging-streak chip. The number counts up smoothly (never jumps)
 * whenever the streak changes, and the icon color shifts at the 7 / 30 / 100
 * day milestones.
 */
export function StreakBadge({ days }: { days: number }) {
  const count = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const [shown, setShown] = useState(days);

  useEffect(() => {
    // Count up from the previously shown value to the new one.
    Animated.timing(count, {
      toValue: days,
      duration: 450,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
    const id = count.addListener(({ value }) => setShown(Math.round(value)));
    return () => count.removeListener(id);
  }, [days, count]);

  useEffect(() => {
    // Tiny pop so an increment is felt, not just read.
    Animated.sequence([
      Animated.timing(pop, {
        toValue: 1.18,
        duration: 110,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(pop, {
        toValue: 1,
        friction: 6,
        tension: 140,
        useNativeDriver: true,
      }),
    ]).start();
  }, [days, pop]);

  if (days <= 0) return null;

  const tier = streakTier(days);
  const tint = TIER_COLORS[tier];
  const label = `${days} day${days === 1 ? "" : "s"}`;

  return (
    <Animated.View
      style={[styles.badge, { transform: [{ scale: pop }] }]}
      accessibilityLabel={`Logging streak: ${label}`}
    >
      <Feather name="zap" size={13} color={tint} />
      <Text style={[styles.count, { color: tint }]}>{shown}</Text>
      <Text style={styles.suffix}>day{shown === 1 ? "" : "s"}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  count: {
    fontSize: typeScale.body,
    fontWeight: "800",
  },
  suffix: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    fontWeight: "600",
  },
});

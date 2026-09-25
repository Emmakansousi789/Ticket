import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { Pr } from "../api/types";
import { formatPr } from "../lib/formatters";
import { ConfettiBurst } from "./ConfettiBurst";
import { colors, radius, shadows, spacing, type as typeScale } from "../theme";

/**
 * Warm, short-lived celebration shown when a log produces a new PR.
 * Fades + rises in with a popping checkmark and a one-shot confetti burst,
 * holds, then fades out. Rendering is controlled by the parent (which clears
 * the `prs` prop after the animation).
 */
export function PrCelebration({ prs, onDone }: { prs: Pr[]; onDone: () => void }) {
  const anim = useRef(new Animated.Value(0)).current;
  const check = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (prs.length === 0) return;
    check.setValue(0);
    Animated.spring(check, {
      toValue: 1,
      friction: 4,
      tension: 140,
      useNativeDriver: true,
    }).start();
    Animated.sequence([
      Animated.timing(anim, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.delay(2200),
      Animated.timing(anim, {
        toValue: 0,
        duration: 400,
        easing: Easing.in(Easing.ease),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) onDone();
    });
  }, [anim, check, prs, onDone]);

  if (prs.length === 0) return null;

  return (
    <View style={styles.outer}>
      <Animated.View
        style={[
          styles.wrap,
          {
            opacity: anim,
            transform: [
              {
                translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }),
              },
            ],
          },
        ]}
        accessibilityLiveRegion="polite"
        accessibilityLabel={`New personal record: ${prs.map((p) => p.movement).join(", ")}`}
      >
        <Animated.View
          style={[
            styles.checkCircle,
            {
              transform: [{ scale: check }],
              opacity: check,
            },
          ]}
        >
          <Feather name="check" size={13} color={colors.accent} />
        </Animated.View>
        <View style={styles.textWrap}>
          <Text style={styles.title}>
            {prs.length === 1 ? "New personal record!" : `${prs.length} new personal records!`}
          </Text>
          <Text style={styles.detail} numberOfLines={2}>
            {prs.map((p) => `${p.movement} — ${formatPr(p)}`).join(" · ")}
          </Text>
        </View>
      </Animated.View>
      <ConfettiBurst trigger={prs} />
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: "relative",
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.onAccent,
    alignItems: "center",
    justifyContent: "center",
  },
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
    ...shadows.button,
  },
  textWrap: { flex: 1 },
  title: {
    color: colors.onAccent,
    fontSize: typeScale.small,
    fontWeight: "800",
  },
  detail: {
    color: colors.onAccent,
    fontSize: typeScale.tiny,
    opacity: 0.9,
    marginTop: 2,
  },
});

import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { colors, palette } from "../theme";

const BIT_COLORS = [colors.accent, colors.gold, colors.ok, colors.accentAlt, palette.rustLight];
const COUNT = 12;

/**
 * One-shot confetti burst — little paper chips that arc out of the center and
 * fall away. Plays once per `trigger` change (the PR banner parent re-keys
 * it). Purely decorative and pointer-transparent.
 */
export function ConfettiBurst({ trigger }: { trigger: unknown }) {
  const anim = useRef(new Animated.Value(0)).current;

  // Deterministic spread so the burst looks the same on every replay.
  const bits = useMemo(
    () =>
      Array.from({ length: COUNT }, (_, i) => ({
        key: i,
        color: BIT_COLORS[i % BIT_COLORS.length],
        angle: (i / COUNT) * Math.PI * 2 + (i % 2 ? 0.22 : -0.18),
        distance: 58 + (i % 4) * 14,
        delay: (i % 3) * 60,
        size: i % 3 === 0 ? 8 : 6,
        spin: i % 2 ? 240 : -200,
      })),
    [],
  );

  useEffect(() => {
    if (trigger == null) return;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 1100,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [anim, trigger]);

  if (trigger == null) return null;

  return (
    <View style={styles.wrap} pointerEvents="none">
      {bits.map((bit) => (
        <Animated.View
          key={bit.key}
          style={[
            styles.bit,
            {
              width: bit.size,
              height: bit.size * 0.6,
              borderRadius: 2,
              backgroundColor: bit.color,
              opacity: anim.interpolate({
                inputRange: [0, 0.12, 0.75, 1],
                outputRange: [0, 1, 1, 0],
              }),
              transform: [
                {
                  translateX: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, Math.cos(bit.angle) * bit.distance],
                  }),
                },
                {
                  translateY: anim.interpolate({
                    inputRange: [0, 0.55, 1],
                    outputRange: [0, -bit.distance * 0.7, bit.distance * 0.25],
                  }),
                },
                {
                  rotate: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["0deg", `${bit.spin}deg`],
                  }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  bit: {
    position: "absolute",
  },
});

import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { BrandMark } from "./BrandMark";
import { colors, gradients, spacing, type as typeScale } from "../theme";

/**
 * Cold-start splash: the logo bounces/scales in (240ms, ease-out) with a
 * slight overshoot while the wordmark fades up behind it. Extracted from
 * RootNavigator so the animation lives with its styles.
 */
export function SplashScreen() {
  const logo = useRef(new Animated.Value(0)).current;
  const word = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      // 0 → 1.12 (ease-out) → spring back to 1: a quick scale-in with a
      // small bounce. The interpolation range stays [0, 1]; overshoot is
      // handled by extrapolation, which keeps the range monotonic.
      Animated.sequence([
        Animated.timing(logo, {
          toValue: 1.12,
          duration: 160,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(logo, {
          toValue: 1,
          friction: 5,
          tension: 120,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(word, {
        toValue: 1,
        duration: 260,
        delay: 80,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  }, [logo, word]);

  return (
    <LinearGradient colors={gradients.screen} style={styles.splash}>
      <Animated.View
        style={[
          {
            transform: [
              {
                scale: logo.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.6, 1],
                  extrapolate: "extend",
                }),
              },
            ],
          },
        ]}
      >
        <BrandMark size={84} />
      </Animated.View>
      <Animated.Text
        style={[
          styles.splashText,
          {
            opacity: word,
            transform: [
              { translateY: word.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
            ],
          },
        ]}
      >
        Ticket
      </Animated.Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  splashText: {
    color: colors.accent,
    fontSize: typeScale.title,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
});

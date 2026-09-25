import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { colors, radius } from "../theme";

/**
 * Custom pull-to-refresh indicator: a little kettlebell that spins while a
 * refresh runs. Screens keep the standard `RefreshControl` for the gesture
 * mechanics (with a transparent tint) and overlay this in its place.
 */
export function KettlebellIndicator({ active, top = 0 }: { active: boolean; top?: number }) {
  const spin = useRef(new Animated.Value(0)).current;
  const swing = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      spin.stopAnimation();
      spin.setValue(0);
      swing.stopAnimation();
      swing.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    const sway = Animated.loop(
      Animated.sequence([
        Animated.timing(swing, {
          toValue: 1,
          duration: 260,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(swing, {
          toValue: 0,
          duration: 260,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    sway.start();
    return () => {
      loop.stop();
      sway.stop();
    };
  }, [active, spin, swing]);

  if (!active) return null;

  return (
    <View style={[styles.overlay, { top }]} pointerEvents="none">
      <Animated.View
        style={{
          transform: [
            { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) },
            {
              translateX: swing.interpolate({ inputRange: [0, 1], outputRange: [-2.5, 2.5] }),
            },
          ],
        }}
      >
        <View style={styles.handle} />
        <View style={styles.body} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 20,
  },
  handle: {
    alignSelf: "center",
    width: 13,
    height: 8,
    borderWidth: 3,
    borderBottomWidth: 0,
    borderColor: colors.accentDeep,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
  },
  body: {
    width: 21,
    height: 15,
    marginTop: -1,
    borderRadius: radius.sm,
    backgroundColor: colors.accent,
    transform: [{ scaleX: 1.15 }],
  },
});

import React, { useRef, useState } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, fonts, radius, type as typeScale } from "../theme";

export type SwipeAction = {
  key: string;
  label: string;
  icon: React.ComponentProps<typeof Feather>["name"];
  color: string;
  onPress: () => void;
};

type Props = {
  children: React.ReactNode;
  /** Tap handler for the card. When the row is open, a tap closes it instead. */
  onPress?: () => void;
  actions: SwipeAction[];
  /** Applied to the sliding front surface (the card). */
  style?: StyleProp<ViewStyle>;
  /** Applied to the outer wrapper (margin, etc.). */
  containerStyle?: StyleProp<ViewStyle>;
  actionWidth?: number;
  borderRadius?: number;
  accessibilityLabel?: string;
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * A horizontal swipe-to-reveal container with a single touchable surface, so
 * taps (onPress) and swipes (PanResponder) never fight each other. The action
 * buttons sit behind the sliding front; a left swipe reveals them.
 */
export function SwipeableRow({
  children,
  onPress,
  actions,
  style,
  containerStyle,
  actionWidth = 84,
  borderRadius = radius.lg,
  accessibilityLabel,
}: Props) {
  const revealWidth = actions.length * actionWidth;
  const translateX = useRef(new Animated.Value(0)).current;
  const offset = useRef(0); // settled offset (0 or -revealWidth)
  const base = useRef(0); // offset at gesture start
  const [open, setOpen] = useState(false);

  const settle = (to: number) => {
    offset.current = to;
    setOpen(to < 0);
    Animated.spring(translateX, {
      toValue: to,
      useNativeDriver: true,
      bounciness: 0,
      speed: 24,
    }).start();
  };

  const close = () => settle(0);

  const pan = useRef(
    PanResponder.create({
      // Claim the gesture only on a clearly horizontal drag, so taps fall
      // through to the Pressable and vertical scrolls go to the ScrollView.
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
      onPanResponderGrant: () => {
        base.current = offset.current;
      },
      onPanResponderMove: (_, g) => {
        translateX.setValue(clamp(base.current + g.dx, -revealWidth, 0));
      },
      onPanResponderRelease: (_, g) => {
        const next = clamp(base.current + g.dx, -revealWidth, 0);
        settle(next < -revealWidth / 2 ? -revealWidth : 0);
      },
      onPanResponderTerminate: () => settle(offset.current),
    }),
  ).current;

  return (
    <View style={[styles.wrap, { borderRadius }, containerStyle]}>
      <View style={[styles.actions, { width: revealWidth }]}>
        {actions.map((a) => (
          <Pressable
            key={a.key}
            onPress={() => {
              close();
              a.onPress();
            }}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            style={[styles.action, { width: actionWidth, backgroundColor: a.color }]}
          >
            <Feather name={a.icon} size={18} color={colors.onAccent} />
            <Text style={styles.actionLabel}>{a.label}</Text>
          </Pressable>
        ))}
      </View>

      <Animated.View style={{ transform: [{ translateX }] }} {...pan.panHandlers}>
        <Pressable
          onPress={() => (open ? close() : onPress?.())}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          style={({ pressed }) => [
            styles.front,
            styles.frontShadow,
            style,
            pressed && styles.frontPressed,
          ]}
        >
          {children}
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "relative",
    overflow: "hidden",
  },
  actions: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    flexDirection: "row",
  },
  action: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  actionLabel: {
    color: colors.onAccent,
    fontSize: typeScale.tiny,
    fontWeight: "700",
    fontFamily: fonts.sansMedium,
  },
  front: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
  },
  frontShadow: {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },
  frontPressed: { opacity: 0.7 },
});

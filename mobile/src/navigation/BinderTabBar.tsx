import React, { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";

/**
 * Rounded notebook dock tab bar. Routes are text labels; the active tab
 * gets a rust underline and a small spring "micro-bounce" when selected.
 * No icons, no folded corners — clean minimal style.
 */
export function BinderTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.strip, { paddingBottom: Math.max(insets.bottom, 6) }]}
      pointerEvents="auto"
    >
      <View style={styles.tabs}>
        {state.routes.map((route, index) => {
          const descriptor = descriptors[route.key];
          const label = (descriptor?.options.title as string | undefined) ?? route.name;

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (state.index !== index && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          return (
            <Tab
              key={route.key}
              label={label}
              isFocused={state.index === index}
              onPress={onPress}
            />
          );
        })}
      </View>
    </View>
  );
}

/** One tab. The label + underline spring up briefly when the tab is selected. */
function Tab({
  label,
  isFocused,
  onPress,
}: {
  label: string;
  isFocused: boolean;
  onPress: () => void;
}) {
  const bounce = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!isFocused) {
      bounce.setValue(1);
      return;
    }
    Animated.sequence([
      Animated.spring(bounce, { toValue: 1.16, friction: 7, tension: 160, useNativeDriver: true }),
      Animated.spring(bounce, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }),
    ]).start();
  }, [bounce, isFocused]);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
      accessibilityRole="button"
      accessibilityState={isFocused ? { selected: true } : {}}
      accessibilityLabel={label}
      style={[styles.tab, isFocused && styles.tabActive]}
    >
      <Animated.View style={{ transform: [{ scale: bounce }] }}>
        <Text style={[styles.label, isFocused && styles.labelActive]}>{label}</Text>
        {isFocused ? (
          <View style={styles.underline}>
            <View style={styles.underlineStroke} />
            <View style={styles.underlineTail} />
          </View>
        ) : (
          <View style={styles.underlineSpacer} />
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: {
    backgroundColor: colors.paper,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.sm,
    shadowColor: colors.shadow,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -3 },
    elevation: 8,
  },
  tabs: {
    flexDirection: "row",
    alignItems: "stretch",
    minHeight: 66,
    paddingHorizontal: spacing.xs,
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.xl,
    shadowColor: colors.shadow,
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 64,
    backgroundColor: "transparent",
  },
  tabActive: {
    backgroundColor: "transparent",
  },
  label: {
    color: colors.muted,
    fontSize: typeScale.body,
    fontFamily: fonts.sans,
    fontWeight: "600",
    letterSpacing: 0.4,
    paddingHorizontal: 2,
  },
  labelActive: {
    color: colors.accentDeep,
    fontWeight: "700",
  },
  underline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginTop: 4,
  },
  underlineSpacer: { height: 7, marginTop: 4 },
  underlineStroke: {
    width: 38,
    height: 3,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
  underlineTail: {
    width: 8,
    height: 8,
    borderRadius: 5,
    backgroundColor: colors.accent,
    opacity: 0.78,
  },
});

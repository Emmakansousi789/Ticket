import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useWearables } from "../wearables/WearableContext";
import { colors, radius, spacing, type as typeScale } from "../theme";
import type { RootStackParamList } from "../navigation/types";

const DISMISSED_KEY = "ticket.connect_watch_dismissed";

/**
 * Day-one wearable connect card. Shown on the Log screen only while the user
 * has no wearable connected (and hasn't dismissed it). One tap opens the
 * Wearables screen; the X dismisses it permanently.
 */
export function ConnectWatchCard() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { anyConnected, loading } = useWearables();
  const [dismissed, setDismissed] = useState<boolean | null>(null); // null = still loading pref
  const [gone, setGone] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    AsyncStorage.getItem(DISMISSED_KEY).then((v) => setDismissed(v === "1"));
  }, []);

  const show = !loading && !anyConnected && dismissed === false && !gone;
  useEffect(() => {
    if (show) {
      Animated.timing(opacity, { toValue: 1, duration: 350, useNativeDriver: true }).start();
    }
  }, [show, opacity]);

  const dismiss = useCallback(() => {
    setGone(true);
    AsyncStorage.setItem(DISMISSED_KEY, "1").catch(() => {});
  }, []);

  if (!show) return null;

  return (
    <Animated.View style={[styles.card, { opacity }]}>
      <Pressable
        onPress={() => navigation.navigate("Wearables")}
        accessibilityRole="button"
        accessibilityLabel="Connect a wearable device"
        style={({ pressed }) => [styles.inner, pressed && { opacity: 0.7 }]}
      >
        <View style={styles.iconWrap}>
          <Feather name="watch" size={18} color={colors.accent} />
        </View>
        <View style={styles.content}>
          <Text style={styles.title}>Connect your watch</Text>
          <Text style={styles.hint}>
            Whoop, Garmin, Apple Health, or Health Connect — sleep and recovery sync automatically.
          </Text>
        </View>
        <Feather name="chevron-right" size={16} color={colors.muted} />
      </Pressable>
      <Pressable
        onPress={dismiss}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Dismiss wearable connect card"
        style={styles.dismiss}
      >
        <Feather name="x" size={15} color={colors.muted} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.md,
    zIndex: 10,
  },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    paddingRight: spacing.xl,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  content: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: typeScale.body,
    fontWeight: "700",
    marginBottom: 2,
  },
  hint: {
    color: colors.muted,
    fontSize: typeScale.small,
    lineHeight: 18,
  },
  dismiss: {
    position: "absolute",
    top: spacing.xs,
    right: spacing.xs,
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
});

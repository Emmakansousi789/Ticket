import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { colors, radius, spacing, type as typeScale } from "../theme";

const SEEN_KEY = "ticket_welcome_seen";

/**
 * First-launch welcome card. Fades in, shows for 4 seconds, then fades out.
 * Tap to dismiss immediately. Uses AsyncStorage so it only shows once.
 */
export function WelcomeCard() {
  const [visible, setVisible] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    AsyncStorage.getItem(SEEN_KEY).then((seen: string | null) => {
      if (!seen) {
        setVisible(true);
        Animated.timing(opacity, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }).start();

        // Auto-dismiss after 4 seconds
        const timer = setTimeout(() => dismiss(), 4000);
        return () => clearTimeout(timer);
      }
    });
  }, []);

  const dismiss = useCallback(() => {
    Animated.timing(opacity, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      setVisible(false);
      AsyncStorage.setItem(SEEN_KEY, "1").catch(() => {});
    });
  }, [opacity]);

  if (!visible) return null;

  return (
    <Animated.View style={[styles.card, { opacity }]} pointerEvents="box-none">
      <Pressable onPress={dismiss} style={styles.inner}>
        <View style={styles.iconWrap}>
          <Feather name="book-open" size={18} color={colors.accent} />
        </View>
        <View style={styles.content}>
          <Text style={styles.title}>Welcome to Ticket</Text>
          <Text style={styles.hint}>
            Your training journal. Log workouts, track PRs, and ask your history anything.
          </Text>
        </View>
        <Feather name="x" size={16} color={colors.muted} />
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
});

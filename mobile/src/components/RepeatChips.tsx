import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { RepeatSuggestion } from "../lib/logSuggestions";
import { colors, radius, spacing, type as typeScale } from "../theme";

/**
 * One-tap "log this again" chips shown above the input bar.
 * Hidden entirely when there are no recent workouts.
 */
export function RepeatChips({
  suggestions,
  onPress,
}: {
  suggestions: RepeatSuggestion[];
  onPress: (s: RepeatSuggestion) => void;
}) {
  if (suggestions.length === 0) return null;
  return (
    <View style={styles.wrap} accessibilityLabel="Log a recent workout again">
      <Text style={styles.caption}>Log again</Text>
      <View style={styles.row}>
        {suggestions.map((s) => (
          <Pressable
            key={s.text}
            onPress={() => onPress(s)}
            hitSlop={6}
            style={({ pressed }) => [styles.chip, pressed && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityLabel={`Log again: ${s.label}`}
          >
            <Feather name="repeat" size={12} color={colors.accent} />
            <Text style={styles.chipText} numberOfLines={1}>
              {s.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: spacing.xs,
  },
  caption: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    fontWeight: "600",
    marginBottom: spacing.xs,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    maxWidth: "100%",
  },
  chipText: {
    color: colors.text,
    fontSize: typeScale.small,
    fontWeight: "600",
    flexShrink: 1,
  },
});

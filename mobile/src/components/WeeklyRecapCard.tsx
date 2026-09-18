import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { WeeklyRecap as RecapData } from "../lib/weeklyRecap";
import { colors, radius, spacing, type as typeScale } from "../theme";

/**
 * Monday-morning recap card: quiet, warm, one glance.
 * Hidden entirely when the week was empty (no guilt mechanics).
 */
export function WeeklyRecapCard({ recap }: { recap: RecapData }) {
  if (recap.empty) return null;

  const prLine =
    recap.prs.length > 0 ? `${recap.prs.length} PR${recap.prs.length === 1 ? "" : "s"}` : null;

  return (
    <View style={styles.card} accessibilityLabel="Weekly recap">
      <View style={styles.head}>
        <Feather name="calendar" size={14} color={colors.accent} />
        <Text style={styles.title}>This week</Text>
      </View>
      <View style={styles.stats}>
        <Stat value={recap.workouts} label={recap.workouts === 1 ? "workout" : "workouts"} />
        <Stat value={recap.activeDays} label="days active" />
        {prLine ? <Stat value={recap.prs.length} label="PRs" highlight /> : null}
      </View>
    </View>
  );
}

function Stat({ value, label, highlight }: { value: number; label: string; highlight?: boolean }) {
  return (
    <View style={[styles.stat, highlight && styles.statHighlight]}>
      <Text style={[styles.statValue, highlight && { color: colors.accent }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: spacing.sm,
  },
  title: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  stats: {
    flexDirection: "row",
    gap: spacing.lg,
  },
  stat: { alignItems: "flex-start" },
  statHighlight: {},
  statValue: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "800",
    lineHeight: 26,
  },
  statLabel: {
    color: colors.muted,
    fontSize: typeScale.tiny,
  },
});

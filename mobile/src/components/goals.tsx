import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { Goal } from "../api/types";
import { Card, Muted, Pill } from "./ui";
import { colors, radius, spacing, type as typeScale } from "../theme";

export function isTimeUnit(unit: string): boolean {
  return /(secs?|seconds?|time|mm:ss|min(utes)?)/i.test(unit);
}

export function fmtTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Progress % toward target; lower-better goals invert (target/current). */
export function goalProgress(g: Goal): number {
  if (g.currentValue == null) return 0;
  const lower = g.type === "benchmark_wod" || g.type === "race_time" || isTimeUnit(g.targetUnit);
  return lower ? (g.targetValue / g.currentValue) * 100 : (g.currentValue / g.targetValue) * 100;
}

export function formatGoalValue(v: number | null, unit: string): string {
  if (v == null) return "—";
  if (isTimeUnit(unit)) return fmtTime(v);
  const rounded = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return `${rounded} ${unit}`;
}

export function GoalCard({
  goal,
  onAbandon,
  compact,
}: {
  goal: Goal;
  onAbandon?: (id: string) => void;
  compact?: boolean;
}) {
  const achieved = goal.status === "achieved";
  const progress = goalProgress(goal);
  return (
    <Card style={styles.goalCard}>
      <View style={styles.headRow}>
        <View style={styles.nameRow}>
          <Feather
            name={achieved ? "check-circle" : "target"}
            size={14}
            color={achieved ? colors.ok : colors.accent}
          />
          <Text style={styles.name}>{goal.name}</Text>
        </View>
        {achieved ? <Pill label="Achieved" tone="ok" /> : null}
      </View>

      {!compact ? (
        <View style={styles.metaRow}>
          <Text style={[styles.current, achieved && styles.currentOk]}>
            {formatGoalValue(goal.currentValue, goal.targetUnit)}
          </Text>
          <Muted>target {formatGoalValue(goal.targetValue, goal.targetUnit)}</Muted>
        </View>
      ) : null}

      <View style={styles.track}>
        <View
          style={[styles.fill, achieved && styles.fillOk, { width: `${Math.min(progress, 100)}%` }]}
        />
      </View>

      <View style={styles.footer}>
        <Text style={[styles.pct, achieved && styles.pctOk]}>{Math.round(progress)}%</Text>
        {goal.deadline ? <Muted>by {goal.deadline}</Muted> : null}
        {!achieved && goal.status === "active" && onAbandon ? (
          <Pressable onPress={() => onAbandon(goal.id)} hitSlop={8}>
            <Text style={styles.abandon}>Abandon</Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  goalCard: { marginBottom: spacing.sm },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexShrink: 1 },
  name: { color: colors.text, fontSize: typeScale.body, fontWeight: "600" },
  metaRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm, marginTop: spacing.sm },
  current: { color: colors.text, fontSize: typeScale.heading, fontWeight: "800" },
  currentOk: { color: colors.ok },
  track: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.hairline,
    borderWidth: 1,
    marginTop: spacing.sm,
    overflow: "hidden",
  },
  fill: { height: "100%", borderRadius: radius.pill, backgroundColor: colors.accent },
  fillOk: { backgroundColor: colors.ok },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.xs + 2,
  },
  pct: { color: colors.accent, fontSize: typeScale.small, fontWeight: "700" },
  pctOk: { color: colors.ok },
  abandon: { color: colors.danger, fontSize: typeScale.tiny, fontWeight: "700" },
});

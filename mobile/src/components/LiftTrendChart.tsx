import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Card, Muted } from "./UI";
import type { StrengthLift } from "../api/types";
import { colors, radius, spacing, type as typeScale } from "../theme";

/**
 * e1RM progression chart for a single lift. Bars grow left→right in
 * chronological order; the best attempt (the strongest e1RM) is highlighted
 * in the accent color. Matches the TrendChart style used on benchmark detail.
 */
export function LiftTrendChart({
  lift,
  unit,
  expanded,
}: {
  lift: StrengthLift;
  unit: string;
  /** Show more bars when expanded (inside an expanded card). */
  expanded?: boolean;
}) {
  const maxBars = expanded ? 12 : 8;
  const history = lift.trend.slice(-maxBars);
  if (history.length < 2) return null;

  const points = history.map((h) => h.value);
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const bestValue = lift.best;

  return (
    <View style={styles.chartWrap}>
      <View style={styles.chart}>
        {history.map((h, i) => {
          const isBest = h.value === bestValue;
          const hgt = Math.max(8, Math.round(((h.value - min) / span) * 90 + 10));
          return (
            <View key={`${h.date}-${i}`} style={styles.chartCol}>
              <View style={[styles.chartBar, isBest && styles.chartBarBest, { height: hgt }]} />
              <Text style={styles.chartDate}>{h.date.slice(5)}</Text>
            </View>
          );
        })}
      </View>
      <Muted>
        e1RM over time · best {Math.round(lift.best)} {unit}
        {lift.recent > lift.best ? "" : ` · latest ${Math.round(lift.recent)} ${unit}`}
      </Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  chartWrap: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  chart: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.xs,
    height: 110,
  },
  chartCol: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  chartBar: {
    width: "100%",
    maxWidth: 22,
    backgroundColor: colors.surfaceGlow,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.sm,
  },
  chartBarBest: {
    backgroundColor: colors.accent,
  },
  chartDate: {
    color: colors.muted,
    fontSize: typeScale.tiny,
  },
});

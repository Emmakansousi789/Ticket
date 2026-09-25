import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { BenchmarkCategory, BenchmarkScoring, BenchmarkSummary } from "../api/types";
import { Card, Pill } from "./ui";
import { colors, radius, spacing, type as typeScale } from "../theme";

export function scoringIsLowerBetter(scoring: BenchmarkScoring): boolean {
  return scoring === "time";
}

export function fmtClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatBenchmarkValue(
  value: number | null,
  scoring: BenchmarkScoring,
  unit?: "kg" | "lb" | null,
): string {
  if (value == null) return "—";
  if (scoring === "time") return fmtClock(value);
  if (scoring === "weight")
    return `${Number.isInteger(value) ? value : value.toFixed(1)} ${unit ?? "kg"}`;
  if (scoring === "reps") return `${value} reps`;
  return `${value} rounds`;
}

export function benchmarkCategoryLabel(category: BenchmarkCategory): string {
  const map: Record<BenchmarkCategory, string> = {
    girl_wod: "Girl WOD",
    hero_wod: "Hero WOD",
    lift: "Lift",
    hyrox: "HYROX",
    race: "Race",
    custom: "Custom",
  };
  return map[category] ?? category;
}

/** Minimal bar-based trend sparkline (no SVG dependency). */
export function BenchmarkSparkline({
  points,
  scoringType,
  height = 34,
}: {
  points: Array<{ date: string; value: number }>;
  scoringType: BenchmarkScoring;
  height?: number;
}) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.value);
  const best = scoringIsLowerBetter(scoringType) ? Math.min(...values) : Math.max(...values);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;

  return (
    <View style={[styles.spark, { height }]}>
      {points.map((p, i) => {
        const h = Math.max(6, Math.round(((p.value - min) / span) * (height - 8) + 4));
        const isBest = p.value === best;
        return (
          <View key={`${p.date}-${i}`} style={styles.sparkCol}>
            <View style={[styles.sparkBar, isBest && styles.sparkBarBest, { height: h }]} />
          </View>
        );
      })}
    </View>
  );
}

export function BenchmarkCard({
  benchmark,
  onPress,
}: {
  benchmark: BenchmarkSummary;
  onPress: () => void;
}) {
  const lower = scoringIsLowerBetter(benchmark.scoringType);
  return (
    <Pressable onPress={onPress}>
      <Card style={styles.card}>
        <View style={styles.headRow}>
          <View style={styles.nameRow}>
            <Feather name={lower ? "clock" : "trending-up"} size={14} color={colors.accent} />
            <Text style={styles.name}>{benchmark.name}</Text>
          </View>
          <Pill label={benchmarkCategoryLabel(benchmark.category)} tone="accent" />
        </View>

        <View style={styles.metricsRow}>
          <View style={styles.metric}>
            <Text style={styles.metricValue}>
              {formatBenchmarkValue(benchmark.best, benchmark.scoringType, benchmark.unit)}
            </Text>
            <Text style={styles.metricLabel}>Best</Text>
          </View>
          <View style={styles.metricDivider} />
          <View style={styles.metric}>
            <Text style={styles.metricValue}>
              {formatBenchmarkValue(benchmark.recent, benchmark.scoringType, benchmark.unit)}
            </Text>
            <Text style={styles.metricLabel}>Latest</Text>
          </View>
          <View style={styles.metricDivider} />
          <View style={styles.metric}>
            <Text style={styles.metricValue}>{benchmark.count}</Text>
            <Text style={styles.metricLabel}>Attempts</Text>
          </View>
        </View>

        <BenchmarkSparkline points={benchmark.trend} scoringType={benchmark.scoringType} />

        <View style={styles.footer}>
          <Text style={styles.detail}>View history</Text>
          <Feather name="chevron-right" size={14} color={colors.muted} />
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.sm, paddingVertical: spacing.md },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexShrink: 1 },
  name: { color: colors.text, fontSize: typeScale.body, fontWeight: "700" },
  metricsRow: { flexDirection: "row", alignItems: "flex-end", marginTop: spacing.md },
  metric: { flex: 1 },
  metricValue: { color: colors.text, fontSize: typeScale.heading, fontWeight: "800" },
  metricLabel: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginTop: 2,
  },
  metricDivider: {
    width: 1,
    height: 28,
    backgroundColor: colors.hairline,
    marginHorizontal: spacing.sm,
    alignSelf: "center",
  },
  spark: { flexDirection: "row", alignItems: "flex-end", gap: 3, marginTop: spacing.md },
  sparkCol: { flex: 1, alignItems: "center", justifyContent: "flex-end" },
  sparkBar: {
    width: "100%",
    maxWidth: 14,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceGlow,
    borderColor: colors.hairline,
    borderWidth: 1,
  },
  sparkBarBest: { backgroundColor: colors.accent, borderColor: colors.accent },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 2,
    marginTop: spacing.sm,
  },
  detail: { color: colors.accent, fontSize: typeScale.small, fontWeight: "700" },
});

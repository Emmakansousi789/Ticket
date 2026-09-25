import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { api } from "../api/client";
import type { BenchmarkHistory, BenchmarkScoring } from "../api/types";
import { AppHeader } from "../components/AppHeader";
import {
  benchmarkCategoryLabel,
  fmtClock,
  formatBenchmarkValue,
  scoringIsLowerBetter,
} from "../components/benchmarks";
import { Card, EmptyState, ErrorBanner, Muted, Pill, Screen } from "../components/ui";
import { colors, radius, spacing, type as typeScale } from "../theme";
import type { RootStackParamList } from "../navigation/types";
import { errorMessage } from "../lib/errors";

type Props = NativeStackScreenProps<RootStackParamList, "BenchmarkDetail">;

function formatDelta(delta: number | null, scoring: BenchmarkScoring): string {
  if (delta == null) return "First";
  if (scoring === "time") {
    const abs = Math.abs(delta);
    const sign = delta >= 0 ? "−" : "+";
    return `${sign}${fmtClock(abs)}`;
  }
  const unit = scoring === "weight" ? " kg" : scoring === "reps" ? " reps" : " rounds";
  const sign = delta >= 0 ? "+" : "−";
  return `${sign}${Math.abs(delta)}${unit}`;
}

function deltaGood(delta: number | null, scoring: BenchmarkScoring): boolean {
  if (delta == null) return false;
  return delta >= 0; // positive delta = improvement in either direction
}

export function BenchmarkDetailScreen({ route }: Props) {
  const { benchmarkId } = route.params;
  const [data, setData] = useState<BenchmarkHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api<BenchmarkHistory>(`/stats/benchmarks/${benchmarkId}/history`);
        setData(res);
      } catch (err) {
        setError(errorMessage(err, "Could not load benchmark"));
      } finally {
        setLoading(false);
      }
    })();
  }, [benchmarkId]);

  const lower = data ? scoringIsLowerBetter(data.benchmark.scoringType) : false;

  return (
    <Screen>
      <AppHeader title={data?.benchmark.name ?? "Benchmark"} />
      {loading ? (
        <Muted>Loading…</Muted>
      ) : error || !data ? (
        <ErrorBanner message={error ?? "Benchmark not found"} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          <Card style={styles.summary}>
            <View style={styles.summaryHead}>
              <View style={styles.nameRow}>
                <Feather name={lower ? "clock" : "trending-up"} size={16} color={colors.accent} />
                <Text style={styles.summaryName}>{data.benchmark.name}</Text>
              </View>
              <Pill label={benchmarkCategoryLabel(data.benchmark.category)} tone="accent" />
            </View>
            <View style={styles.metrics}>
              <View style={styles.metric}>
                <Text style={styles.metricValue}>
                  {formatBenchmarkValue(data.best, data.benchmark.scoringType, data.unit)}
                </Text>
                <Muted>Personal best</Muted>
              </View>
              <View style={styles.metric}>
                <Text style={styles.metricValue}>
                  {formatBenchmarkValue(data.recent, data.benchmark.scoringType, data.unit)}
                </Text>
                <Muted>Most recent</Muted>
              </View>
              <View style={styles.metric}>
                <Text style={styles.metricValue}>{data.count}</Text>
                <Muted>Attempts</Muted>
              </View>
            </View>
          </Card>

          {data.history.length === 0 ? (
            <EmptyState
              title="No attempts yet"
              icon="activity"
              hint="Log this benchmark and your history will build here."
            />
          ) : (
            <>
              <SectionTitle>Trend</SectionTitle>
              <TrendChart data={data} />

              <SectionTitle>History</SectionTitle>
              {data.history
                .slice()
                .reverse()
                .map((a, i) => (
                  <Card key={`${a.date}-${i}`} style={styles.attempt}>
                    <View style={styles.attemptLeft}>
                      <Text style={styles.attemptDate}>{a.date}</Text>
                      <Text style={styles.attemptValue}>
                        {formatBenchmarkValue(a.value, data.benchmark.scoringType, data.unit)}
                      </Text>
                    </View>
                    <View style={styles.attemptRight}>
                      {a.isBest ? <Pill label="PR" tone="ok" /> : null}
                      <Text
                        style={[
                          styles.delta,
                          a.delta != null &&
                            (deltaGood(a.delta, data.benchmark.scoringType)
                              ? styles.deltaGood
                              : styles.deltaBad),
                        ]}
                      >
                        {formatDelta(a.delta, data.benchmark.scoringType)}
                      </Text>
                    </View>
                  </Card>
                ))}
            </>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

function TrendChart({ data }: { data: BenchmarkHistory }) {
  const points = data.history.map((h) => h.value);
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const best = data.best;

  return (
    <Card style={styles.chartCard}>
      <View style={styles.chart}>
        {data.history.map((h, i) => {
          const hgt = Math.max(8, Math.round(((h.value - min) / span) * 120 + 10));
          return (
            <View key={`${h.date}-${i}`} style={styles.chartCol}>
              <View style={[styles.chartBar, h.isBest && styles.chartBarBest, { height: hgt }]} />
              <Text style={styles.chartDate}>{h.date.slice(5)}</Text>
            </View>
          );
        })}
      </View>
      <Muted>
        Taller bars are better · {formatBenchmarkValue(best, data.benchmark.scoringType, data.unit)}{" "}
        is your best
      </Muted>
    </Card>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <View style={styles.sectionTick} />
      <Text style={styles.section}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { paddingVertical: spacing.md },
  summaryHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexShrink: 1 },
  summaryName: { color: colors.text, fontSize: typeScale.heading, fontWeight: "800" },
  metrics: { flexDirection: "row", marginTop: spacing.md, gap: spacing.md },
  metric: { flex: 1 },
  metricValue: { color: colors.text, fontSize: typeScale.heading, fontWeight: "800" },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  sectionTick: { width: 3, height: 14, borderRadius: radius.pill, backgroundColor: colors.accent },
  section: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  chartCard: { paddingVertical: spacing.md },
  chart: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 4,
    minHeight: 150,
  },
  chartCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 4 },
  chartBar: {
    width: "100%",
    maxWidth: 22,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceGlow,
    borderColor: colors.hairline,
    borderWidth: 1,
  },
  chartBarBest: { backgroundColor: colors.accent, borderColor: colors.accent },
  chartDate: { color: colors.muted, fontSize: typeScale.tiny },
  attempt: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  attemptLeft: { gap: 2 },
  attemptDate: { color: colors.muted, fontSize: typeScale.small },
  attemptValue: { color: colors.text, fontSize: typeScale.body, fontWeight: "700" },
  attemptRight: { alignItems: "flex-end", gap: spacing.xs },
  delta: { color: colors.muted, fontSize: typeScale.small, fontWeight: "700" },
  deltaGood: { color: colors.ok },
  deltaBad: { color: colors.danger },
});

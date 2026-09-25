import React, { useCallback, useState } from "react";
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { Card, Muted } from "./UI";
import type { MacroGoals } from "../api/types";
import type { VitalityCategory, VitalitySummary } from "../vitality/types";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";

// Enable LayoutAnimation on Android
if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/* ─── Tiny sparkline (no SVG) ─── */

function Sparkline({
  points,
  height = 28,
  color = colors.accent,
}: {
  points: Array<{ date: string; value: number }>;
  height?: number;
  color?: string;
}) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.value);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;

  return (
    <View style={[styles.sparkContainer, { height }]}>
      {points.map((p, i) => {
        const h = Math.max(4, Math.round(((p.value - min) / span) * (height - 6) + 3));
        return (
          <View key={`${p.date}-${i}`} style={styles.sparkCol}>
            <View style={[styles.sparkBar, { height: h, backgroundColor: color }]} />
          </View>
        );
      })}
    </View>
  );
}

/* ─── Sleep Card ─── */

export function SleepCard({ data }: { data: Extract<VitalitySummary, { category: "sleep" }> }) {
  const { avgHours, avgScore, latest, trend, summary } = data;
  return (
    <Card style={styles.vitalityCard}>
      <View style={styles.cardHead}>
        <View style={styles.cardTitleRow}>
          <Feather name="moon" size={16} color={colors.accent} />
          <Text style={styles.cardTitle}>Sleep</Text>
        </View>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={styles.metricValue}>{fmtHours(avgHours)}</Text>
          <Text style={styles.metricLabel}>avg (last 3 days)</Text>
        </View>
        {avgScore != null ? (
          <View style={styles.metric}>
            <Text style={styles.metricValue}>{avgScore}%</Text>
            <Text style={styles.metricLabel}>quality</Text>
          </View>
        ) : null}
      </View>

      <Sparkline points={trend} color={colors.accent} />

      {summary ? <Text style={styles.summaryNote}>*{summary}</Text> : null}
    </Card>
  );
}

/* ─── HRV / Recovery Card ─── */

export function HrvCard({ data }: { data: Extract<VitalitySummary, { category: "hrv" }> }) {
  const { latestHrv, latestReadiness, trend, summary } = data;
  return (
    <Card style={styles.vitalityCard}>
      <View style={styles.cardHead}>
        <View style={styles.cardTitleRow}>
          <Feather name="heart" size={16} color={colors.accent} />
          <Text style={styles.cardTitle}>Recovery</Text>
        </View>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={styles.metricValue}>
            {latestReadiness != null
              ? `${latestReadiness}%`
              : latestHrv != null
                ? `${Math.round(latestHrv)}ms`
                : "—"}
          </Text>
          <Text style={styles.metricLabel}>
            {latestReadiness != null ? "HRV Readiness" : "HRV"}
          </Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricValue}>Today</Text>
          <Text style={styles.metricLabel}>latest</Text>
        </View>
      </View>

      <Sparkline points={trend} color={colors.accent} />

      {summary ? <Text style={styles.summaryNote}>*{summary}</Text> : null}
    </Card>
  );
}

/* ─── Macros Card ─── */

export function MacrosCard({
  data,
  goals,
  onEditGoals,
}: {
  data: Extract<VitalitySummary, { category: "macros" }>;
  goals?: MacroGoals | null;
  onEditGoals?: () => void;
}) {
  const { avgCalories, avgProtein, avgCarbs, avgFat, trend, summary } = data;

  const hasMacros = avgProtein != null || avgCarbs != null || avgFat != null;
  const hasGoals =
    goals != null &&
    (goals.calories != null ||
      goals.proteinG != null ||
      goals.carbsG != null ||
      goals.fatG != null);

  // Vs-goal progress: today's most recent totals vs targets. Uses trend tail
  // (latest day with calories) for calories; averages for P/C/F.
  const todayCal = trend.length > 0 ? trend[trend.length - 1]!.value : null;
  const rows: Array<{ label: string; value: number; goal: number; unit: string }> = [];
  if (goals) {
    if (goals.calories != null && todayCal != null)
      rows.push({ label: "Calories", value: todayCal, goal: goals.calories, unit: "cal" });
    if (goals.proteinG != null && avgProtein != null)
      rows.push({ label: "Protein", value: avgProtein, goal: goals.proteinG, unit: "g" });
    if (goals.carbsG != null && avgCarbs != null)
      rows.push({ label: "Carbs", value: avgCarbs, goal: goals.carbsG, unit: "g" });
    if (goals.fatG != null && avgFat != null)
      rows.push({ label: "Fat", value: avgFat, goal: goals.fatG, unit: "g" });
  }

  return (
    <Card style={styles.vitalityCard}>
      <View style={styles.cardHead}>
        <View style={styles.cardTitleRow}>
          <Feather name="coffee" size={16} color={colors.accent} />
          <Text style={styles.cardTitle}>Macros</Text>
        </View>
        {onEditGoals ? (
          <Pressable
            onPress={onEditGoals}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Edit macro goals"
            style={({ pressed }) => [styles.goalEditBtn, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.goalEditText}>{hasGoals ? "Edit goal" : "Set goal"}</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={styles.macroBreakdown}>
            {avgProtein != null ? `P: ${Math.round(avgProtein)}g` : ""}
            {avgCarbs != null ? ` / C: ${Math.round(avgCarbs)}g` : ""}
            {avgFat != null ? ` / F: ${Math.round(avgFat)}g` : ""}
          </Text>
          <Text style={styles.metricLabel}>3-day avg</Text>
        </View>
      </View>

      {hasGoals ? (
        <View style={styles.goalRows}>
          {rows.map((r) => {
            const pct = Math.min(1, r.value / r.goal);
            return (
              <View key={r.label} style={styles.goalRow}>
                <Text style={styles.goalRowLabel}>{r.label}</Text>
                <View style={styles.goalBarTrack}>
                  <View style={[styles.goalBarFill, { width: `${Math.round(pct * 100)}%` }]} />
                </View>
                <Text style={styles.goalRowValue}>
                  {Math.round(r.value)} / {Math.round(r.goal)} {r.unit}
                </Text>
              </View>
            );
          })}
        </View>
      ) : avgCalories != null ? (
        <Text style={styles.calTarget}>{Math.round(avgCalories)} cal target</Text>
      ) : null}

      {trend.length > 0 ? <Sparkline points={trend} color={colors.accent} /> : null}

      {summary ? <Text style={styles.summaryNote}>*{summary}</Text> : null}
    </Card>
  );
}

/* ─── Mood Card ─── */

export function MoodCard({ data }: { data: Extract<VitalitySummary, { category: "mood" }> }) {
  const { avgScore, latest, trend, summary } = data;

  const moodEmoji = (score: number): string => {
    if (score >= 8) return "🔥";
    if (score >= 6) return "😊";
    if (score >= 4) return "😐";
    return "😮‍💨";
  };

  return (
    <Card style={styles.vitalityCard}>
      <View style={styles.cardHead}>
        <View style={styles.cardTitleRow}>
          <Feather name="smile" size={16} color={colors.accent} />
          <Text style={styles.cardTitle}>Mood</Text>
        </View>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={styles.metricValue}>
            {moodEmoji(avgScore)} {avgScore.toFixed(1)}/10
          </Text>
          <Text style={styles.metricLabel}>3-day avg</Text>
        </View>
        {latest?.label ? (
          <View style={styles.metric}>
            <Text style={styles.metricValue}>{latest.label}</Text>
            <Text style={styles.metricLabel}>today</Text>
          </View>
        ) : null}
      </View>

      <Sparkline points={trend} color={colors.accent} />

      {summary ? <Text style={styles.summaryNote}>*{summary}</Text> : null}
    </Card>
  );
}

/* ─── Stress Card ─── */

export function StressCard({ data }: { data: Extract<VitalitySummary, { category: "stress" }> }) {
  const { avgScore, latest, trend, summary } = data;

  return (
    <Card style={styles.vitalityCard}>
      <View style={styles.cardHead}>
        <View style={styles.cardTitleRow}>
          <Feather name="activity" size={16} color={colors.accent} />
          <Text style={styles.cardTitle}>Stress</Text>
        </View>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={styles.metricValue}>{latest ? Math.round(latest.score) : "–"}</Text>
          <Text style={styles.metricLabel}>today (0–100)</Text>
        </View>
        {latest?.label ? (
          <View style={styles.metric}>
            <Text style={styles.metricValue}>{latest.label}</Text>
            <Text style={styles.metricLabel}>garmin read</Text>
          </View>
        ) : null}
      </View>

      <Sparkline points={trend} color={colors.accent} />

      {summary ? <Text style={styles.summaryNote}>*{summary}</Text> : null}
    </Card>
  );
}

/* ─── Manage Dashboard Panel ─── */

const ALL_CATEGORIES: Array<{
  key: VitalityCategory;
  label: string;
  icon: React.ComponentProps<typeof Feather>["name"];
}> = [
  { key: "sleep", label: "Sleep", icon: "moon" },
  { key: "hrv", label: "Recovery / HRV", icon: "heart" },
  { key: "macros", label: "Macros", icon: "coffee" },
  { key: "mood", label: "Mood", icon: "smile" },
];

export function ManageDashboard({
  pinned,
  hidden,
  onToggle,
}: {
  pinned: VitalityCategory[];
  hidden: VitalityCategory[];
  onToggle: (cat: VitalityCategory) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={styles.manageToggle}>
      <Pressable
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setExpanded((s) => !s);
        }}
        hitSlop={8}
        style={({ pressed }) => [styles.manageToggleRow, pressed && { opacity: 0.7 }]}
        accessibilityLabel="Manage Dashboard"
      >
        <Feather name="sliders" size={14} color={colors.muted} />
        <Text style={styles.manageToggleText}>Manage Dashboard</Text>
        <Feather name={expanded ? "chevron-up" : "chevron-down"} size={14} color={colors.muted} />
      </Pressable>

      {expanded ? (
        <View style={styles.manageList}>
          {ALL_CATEGORIES.map((cat) => {
            const isActive = pinned.includes(cat.key) && !hidden.includes(cat.key);
            return (
              <Pressable
                key={cat.key}
                onPress={() => {
                  LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                  onToggle(cat.key);
                }}
                hitSlop={6}
                style={({ pressed }) => [
                  styles.manageItem,
                  isActive && styles.manageItemActive,
                  pressed && { opacity: 0.7 },
                ]}
                accessibilityLabel={`Toggle ${cat.label}`}
              >
                <View style={styles.manageItemLeft}>
                  <Feather
                    name={cat.icon}
                    size={14}
                    color={isActive ? colors.accent : colors.muted}
                  />
                  <Text style={[styles.manageItemLabel, isActive && styles.manageItemLabelActive]}>
                    {cat.label}
                  </Text>
                </View>
                <Feather
                  name={isActive ? "eye" : "eye-off"}
                  size={14}
                  color={isActive ? colors.accent : colors.muted}
                />
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/* ─── Helpers ─── */

function fmtHours(h: number): string {
  const hrs = Math.floor(h);
  const mins = Math.round((h - hrs) * 60);
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

/* ─── Styles ─── */

const styles = StyleSheet.create({
  vitalityCard: {
    marginBottom: spacing.sm,
    paddingVertical: spacing.md,
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  cardTitle: {
    color: colors.text,
    fontSize: typeScale.body,
    fontFamily: fonts.sans,
    fontWeight: "700",
  },
  metricsRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
  metric: {
    flex: 1,
  },
  metricValue: {
    color: colors.text,
    fontSize: typeScale.heading,
    fontWeight: "800",
  },
  metricLabel: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginTop: 2,
  },
  macroBreakdown: {
    color: colors.text,
    fontSize: typeScale.body,
    fontWeight: "700",
    lineHeight: 22,
  },
  calTarget: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontWeight: "600",
    marginBottom: spacing.xs,
  },
  /* Macro goals */
  goalEditBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  goalEditText: {
    color: colors.accent,
    fontSize: typeScale.tiny,
    fontWeight: "700",
  },
  goalRows: {
    gap: spacing.xs,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  goalRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  goalRowLabel: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    fontWeight: "700",
    width: 56,
  },
  goalBarTrack: {
    flex: 1,
    height: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceGlass,
    overflow: "hidden",
  },
  goalBarFill: {
    height: "100%",
    borderRadius: radius.sm,
    backgroundColor: colors.accent,
  },
  goalRowValue: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  sparkContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 3,
    marginTop: spacing.sm,
  },
  sparkCol: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  sparkBar: {
    width: "100%",
    maxWidth: 10,
    borderRadius: radius.sm,
    opacity: 0.6,
  },
  summaryNote: {
    fontFamily: fonts.sans,
    fontSize: typeScale.small,
    fontStyle: "italic",
    color: colors.muted,
    marginTop: spacing.sm,
    lineHeight: 18,
  },
  /* Manage Dashboard */
  manageToggle: {
    marginBottom: spacing.md,
  },
  manageToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  manageToggleText: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontWeight: "600",
    flex: 1,
  },
  manageList: {
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  manageItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
  },
  manageItemActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  manageItemLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  manageItemLabel: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontWeight: "600",
  },
  manageItemLabelActive: {
    color: colors.text,
  },
});

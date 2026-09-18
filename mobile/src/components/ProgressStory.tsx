import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { WorkoutThreadMember } from "../api/types";
import { storySummary, threadStory, type StoryStep } from "../lib/progression";
import { colors, radius, spacing, type as typeScale } from "../theme";

export function ProgressStory({ members }: { members: WorkoutThreadMember[] }) {
  const { started, now, improvements } = storySummary(members);
  const steps = threadStory(members);
  if (!started) return null;

  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <Feather name="trending-up" size={15} color={colors.accent} />
        <Text style={styles.title}>Progress story</Text>
        {improvements > 0 ? (
          <Text style={styles.badge}>
            {improvements} improvement{improvements === 1 ? "" : "s"}
          </Text>
        ) : null}
      </View>
      <Text style={styles.line}>
        <Text style={styles.bold}>Started:</Text> {started}
      </Text>
      {now && now !== started ? (
        <Text style={styles.line}>
          <Text style={styles.bold}>Latest:</Text> {now}
        </Text>
      ) : null}
      {steps.length > 0 ? (
        <View style={styles.steps}>
          {steps.slice(-4).map((s, i) => (
            <View key={`${s.label}-${i}`} style={styles.stepRow}>
              <Text style={styles.stepLabel}>{s.label}</Text>
              <Text style={styles.stepDetail}>{s.detail}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.hint}>
          Log this workout again and your progress will appear here automatically.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: spacing.sm,
  },
  title: {
    color: colors.text,
    fontSize: typeScale.small,
    fontWeight: "800",
    flex: 1,
  },
  badge: {
    color: colors.accent,
    fontSize: typeScale.tiny,
    fontWeight: "700",
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    overflow: "hidden",
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  line: {
    color: colors.text,
    fontSize: typeScale.small,
    lineHeight: 20,
  },
  bold: { fontWeight: "700" },
  steps: { marginTop: spacing.sm, gap: 6 },
  stepRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  stepLabel: { color: colors.accent, fontWeight: "700", fontSize: typeScale.small },
  stepDetail: { color: colors.text, fontSize: typeScale.small, flexShrink: 1 },
  hint: {
    color: colors.muted,
    fontSize: typeScale.small,
    marginTop: spacing.xs,
    lineHeight: 19,
  },
});

import React, { useCallback, useEffect, useState } from "react";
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
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../api/client";
import type { MacroGoals, Pr, Progression, TimelineEntry, User } from "../api/types";
import { isoDayKey, shortDate, todayKey } from "../lib/dates";
import { formatPr } from "../lib/formatters";
import { computeDips, type Dip } from "../lib/dips";
import { colors, radius, spacing, type as typeScale } from "../theme";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type Summary = {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  prs: Pr[];
  progressions: Progression[];
  entries: TimelineEntry[];
};

type Props = {
  /** Notifies the parent of the loaded entry count (for empty-state UX). */
  onLoaded?: (entryCount: number) => void;
  /** Bumped by the parent after a save/undo to force a reload. */
  refreshSignal?: number;
};

const EMPTY: Summary = {
  calories: 0,
  proteinG: 0,
  carbsG: 0,
  fatG: 0,
  prs: [],
  progressions: [],
  entries: [],
};

function macroNum(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

/**
 * Collapsible daily summary card.
 * Collapsed: date + mini stats + "tap to expand" affordance.
 * Expanded: full journal feed.
 */
/** Total the day's macro entries into a single additive summary. */
function sumMacros(entries: TimelineEntry[]): Omit<Summary, "prs" | "progressions" | "entries"> {
  let calories = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;

  for (const e of entries) {
    if (e.entryType !== "macros") continue;
    const p = e.payload ?? {};
    calories += macroNum(p.calories);
    proteinG += macroNum(p.proteinG);
    carbsG += macroNum(p.carbsG);
    fatG += macroNum(p.fatG);
  }

  return { calories, proteinG, carbsG, fatG };
}

export function DailySummary({ onLoaded, refreshSignal }: Props = {}) {
  const [data, setData] = useState<Summary>(EMPTY);
  const [expanded, setExpanded] = useState(false);
  const [dips, setDips] = useState<Dip[]>([]);
  const [macroGoals, setMacroGoals] = useState<MacroGoals | null>(null);

  const load = useCallback(async () => {
    const today = todayKey();
    try {
      // 8 days of history so dips can compare today against the trailing week.
      const from = isoDayKey(new Date(new Date(`${today}T00:00:00Z`).getTime() - 7 * 86_400_000));
      const [timeline, prsRes, progRes, meRes] = await Promise.all([
        api<{ entries: TimelineEntry[] }>(`/timeline?from=${from}&to=${today}&limit=200`),
        api<{ prs: Pr[] }>("/prs"),
        api<{ progressions: Progression[] }>("/progressions"),
        api<{ user: User }>("/auth/me"),
      ]);

      setMacroGoals(meRes.user.macroGoals ?? null);

      const allEntries = timeline.entries;
      const entries = allEntries.filter((e) => e.entryDate === today);

      setData({
        ...sumMacros(entries),
        prs: prsRes.prs.filter((p) => shortDate(p.achievedAt) === today),
        progressions: progRes.progressions.filter((p) => shortDate(p.achievedAt) === today),
        entries,
      });
      setDips(computeDips(allEntries, today));
      onLoaded?.(entries.length);
    } catch {
      // leave last-known summary on failure
    }
  }, [onLoaded]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Reload immediately when the parent signals a save/undo (e.g. the undo
  // toast fired) so today's card never lags behind the journal.
  useEffect(() => {
    if (refreshSignal) void load();
  }, [refreshSignal, load]);

  const dateLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const entryCount = data.entries.length;
  const hasPrs = data.prs.length > 0;
  const hasProgressions = data.progressions.length > 0;
  const hasAnything = entryCount > 0 || hasPrs || hasProgressions;
  const calGoal = macroGoals?.calories ?? null;

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((e) => !e);
  };

  return (
    <Pressable
      onPress={toggle}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={expanded ? "Collapse daily summary" : "Expand daily summary"}
    >
      {/* Collapsed always-visible header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.date}>{dateLabel}</Text>
          {!hasAnything ? (
            <Text style={styles.emptyHint}>Nothing logged yet — tap below to start.</Text>
          ) : (
            <View style={styles.miniStats}>
              {data.calories > 0 ? (
                <View style={styles.miniStat}>
                  <Text style={styles.miniStatValue}>
                    {Math.round(data.calories)}
                    {calGoal != null ? (
                      <Text style={styles.miniStatGoal}> / {calGoal.toLocaleString()}</Text>
                    ) : null}
                  </Text>
                  <Text style={styles.miniStatLabel}>
                    {calGoal != null ? "cal vs goal" : "cal"}
                  </Text>
                </View>
              ) : null}
              {entryCount > 0 ? (
                <View style={styles.miniStat}>
                  <Text style={styles.miniStatValue}>{entryCount}</Text>
                  <Text style={styles.miniStatLabel}>entries</Text>
                </View>
              ) : null}
              {hasPrs ? (
                <View style={styles.miniStat}>
                  <Feather name="award" size={12} color={colors.accent} />
                  <Text style={[styles.miniStatValue, { color: colors.accent }]}>
                    {data.prs.length} PR{data.prs.length === 1 ? "" : "s"}
                  </Text>
                </View>
              ) : null}
              {hasProgressions ? (
                <View style={styles.miniStat}>
                  <Feather name="arrow-up-circle" size={12} color={colors.accent} />
                  <Text style={[styles.miniStatValue, { color: colors.accent }]}>
                    {data.progressions.length} upgrade{data.progressions.length === 1 ? "" : "s"}
                  </Text>
                </View>
              ) : null}
            </View>
          )}
        </View>
        <View style={styles.expandHint}>
          <Feather name={expanded ? "chevron-up" : "chevron-down"} size={18} color={colors.muted} />
          {!expanded && hasAnything ? <Text style={styles.expandLabel}>tap to expand</Text> : null}
        </View>
      </View>

      {/* Dips row: visible even when collapsed so rough days stand out */}
      {dips.length > 0 ? (
        <View style={styles.dipsRow}>
          {dips.map((d) => (
            <View key={d.metric} style={styles.dip}>
              <Feather name="trending-down" size={12} color={colors.accent} />
              <Text style={styles.dipText} numberOfLines={1}>
                {d.label} down {Math.round(d.pctDrop)}% vs your week
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Expanded journal feed */}
      {expanded && hasAnything ? (
        <View style={styles.feed}>
          <View style={styles.divider} />
          {data.entries.map((e) => (
            <FeedEntry key={e.id} entry={e} />
          ))}
          {data.prs.map((p) => (
            <View key={`pr-${p.id}`} style={styles.annotation}>
              <View style={[styles.annotationAccent, { backgroundColor: colors.accent }]} />
              <Text style={styles.annotationText}>
                PR: {p.movement} — {formatPr(p)}
              </Text>
            </View>
          ))}
          {data.progressions.map((p) => (
            <View key={`pg-${p.id}`} style={styles.annotation}>
              <View style={[styles.annotationAccent, { backgroundColor: colors.accent }]} />
              <Text style={styles.annotationText}>
                Upgrade: {p.fromMovement ?? "baseline"} → {p.toMovement ?? "harder variation"}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

function FeedEntry({ entry }: { entry: TimelineEntry }) {
  const note = describeEntry(entry);
  return (
    <View style={styles.entry}>
      <View style={styles.entryDot} />
      <View style={styles.entryContent}>
        <Text style={styles.entryRaw}>{note.raw}</Text>
        {note.annotation ? (
          <View style={styles.entryAnnotation}>
            <View style={[styles.annotationAccent, { backgroundColor: note.accentColor }]} />
            <Text style={styles.annotationText}>{note.annotation}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function describeEntry(e: TimelineEntry): {
  raw: string;
  annotation: string | null;
  // Single restrained accent for every category — no per-type color coding.
  accentColor: string;
} {
  const p = e.payload ?? {};
  switch (e.entryType) {
    case "workout": {
      const title = typeof p.title === "string" && p.title ? p.title : "Workout";
      const sets = typeof p.setCount === "number" ? p.setCount : null;
      const tags =
        Array.isArray(p.contextTags) && p.contextTags.length ? p.contextTags.join(", ") : null;
      const bits = [sets ? `${sets} sets` : null, tags].filter(Boolean);
      return {
        raw: title,
        annotation: bits.length ? `Workout noted · ${bits.join(" · ")}` : "Workout noted",
        accentColor: colors.accent,
      };
    }
    case "macros": {
      const cal = macroNum(p.calories);
      const bits = [
        cal ? `${cal} cal` : null,
        macroNum(p.proteinG) ? `${macroNum(p.proteinG)}g P` : null,
        macroNum(p.carbsG) ? `${macroNum(p.carbsG)}g C` : null,
        macroNum(p.fatG) ? `${macroNum(p.fatG)}g F` : null,
      ].filter(Boolean);
      return {
        raw: "Macros",
        annotation: bits.length ? `Macros logged · ${bits.join(" · ")}` : "Macros logged",
        accentColor: colors.accent,
      };
    }
    case "note":
      return {
        raw: typeof p.text === "string" ? p.text : "Note",
        annotation: "Note saved",
        accentColor: colors.accent,
      };
    case "sleep":
      return { raw: "Sleep", annotation: "Sleep synced from wearable", accentColor: colors.accent };
    case "recovery":
      return {
        raw: "Recovery",
        annotation: "Recovery score synced",
        accentColor: colors.accent,
      };
    case "strain":
      return {
        raw: "Strain",
        annotation: "Strain synced from wearable",
        accentColor: colors.accent,
      };
    case "stress":
      return { raw: "Stress", annotation: "Stress data synced", accentColor: colors.accent };
    case "activity":
      return {
        raw: "Activity",
        annotation: "Activity synced from wearable",
        accentColor: colors.accent,
      };
    default:
      return { raw: "Entry", annotation: null, accentColor: colors.accent };
  }
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopColor: colors.hairline,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.inactiveSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  dipText: {
    color: colors.accent,
    fontSize: typeScale.small,
    fontWeight: "600",
  },
  headerLeft: {
    flex: 1,
  },
  date: {
    color: colors.text,
    fontSize: typeScale.heading,
    fontWeight: "600",
    letterSpacing: -0.3,
  },
  emptyHint: {
    color: colors.muted,
    fontSize: typeScale.small,
    marginTop: spacing.xs,
  },
  miniStats: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  miniStat: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  miniStatValue: {
    color: colors.text,
    fontSize: typeScale.body,
    fontWeight: "600",
  },
  miniStatLabel: {
    color: colors.muted,
    fontSize: typeScale.tiny,
  },
  miniStatGoal: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontWeight: "500",
  },
  expandHint: {
    alignItems: "center",
    gap: 2,
    marginLeft: spacing.sm,
  },
  expandLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "500",
  },
  feed: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
  entry: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  entryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
    marginTop: 7,
  },
  entryContent: {
    flex: 1,
    gap: 2,
  },
  entryRaw: {
    color: colors.text,
    fontSize: typeScale.body,
    lineHeight: 22,
  },
  entryAnnotation: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  annotation: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  annotationAccent: {
    display: "none",
  },
  annotationText: {
    color: colors.textSoft,
    fontSize: typeScale.small,
    flex: 1,
  },
});

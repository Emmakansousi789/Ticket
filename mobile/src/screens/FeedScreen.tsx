import React, { useCallback, useState } from "react";
import {
  LayoutAnimation,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  UIManager,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { api } from "../api/client";
import type { TimelineEntry } from "../api/types";
import { AppHeader } from "../components/AppHeader";
import { Card, EmptyState, Muted, Screen } from "../components/ui";
import { usePreferences } from "../preferences/PreferencesContext";
import { FeedSkeleton } from "../components/Skeleton";
import { KettlebellIndicator } from "../components/KettlebellRefresh";
import { NotebookEmpty } from "../components/NotebookEmpty";
import { formatPr } from "../lib/formatters";
import { colors, radius, spacing, type as typeScale } from "../theme";
import type { RootStackParamList } from "../navigation/types";
import { errorMessage } from "../lib/errors";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function dayLabel(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00");
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const yesterday = new Date(today.getTime() - 86_400_000).toISOString().slice(0, 10);
  if (dateStr === todayStr) return "Today";
  if (dateStr === yesterday) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

function describeEntry(e: TimelineEntry): {
  raw: string;
  annotation: string | null;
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
        annotation: bits.length ? bits.join(" · ") : null,
        accentColor: colors.accent,
      };
    }
    case "macros": {
      const cal = typeof p.calories === "number" ? p.calories : 0;
      const bits = [
        cal ? `${cal} cal` : null,
        typeof p.proteinG === "number" ? `${p.proteinG}g P` : null,
        typeof p.carbsG === "number" ? `${p.carbsG}g C` : null,
        typeof p.fatG === "number" ? `${p.fatG}g F` : null,
      ].filter(Boolean);
      return {
        raw: "Macros",
        annotation: bits.length ? bits.join(" · ") : null,
        accentColor: colors.accent,
      };
    }
    case "note":
      return {
        raw: typeof p.text === "string" ? p.text : "Note",
        annotation: null,
        accentColor: colors.accent,
      };
    case "sleep":
      return { raw: "Sleep", annotation: "Wearable data synced", accentColor: colors.accent };
    case "recovery":
      return { raw: "Recovery", annotation: "Score synced", accentColor: colors.accent };
    case "strain":
      return { raw: "Strain", annotation: "Synced", accentColor: colors.accent };
    case "stress":
      return { raw: "Stress", annotation: "Synced", accentColor: colors.accent };
    case "activity":
      return { raw: "Activity", annotation: "Synced", accentColor: colors.accent };
    default:
      return { raw: "Entry", annotation: null, accentColor: colors.accent };
  }
}

/** True when the ISO date falls within the current Mon–Sun week (UTC). */
function withinWeek(iso: string): boolean {
  const t = new Date(iso).getTime();
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay();
  const back = day === 0 ? 6 : day - 1;
  d.setUTCDate(d.getUTCDate() - back);
  const start = d.getTime();
  return !Number.isNaN(t) && t >= start && t < start + 7 * 86_400_000;
}

export function FeedScreen() {
  const { digestMode } = usePreferences();
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ entries: TimelineEntry[] }>("/timeline?limit=200");
      setEntries(res.entries);
    } catch (err) {
      setError(errorMessage(err, "Could not load activity"));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const grouped = new Map<string, TimelineEntry[]>();
  for (const e of entries) {
    const dk = dayKey(e.entryDate);
    const arr = grouped.get(dk) ?? [];
    arr.push(e);
    grouped.set(dk, arr);
  }

  const dayKeys = Array.from(grouped.keys()).sort((a, b) => b.localeCompare(a));

  return (
    <Screen>
      <AppHeader title="Feed" />

      {/* The list stays mounted during a pull so the custom kettlebell
          refresh indicator can spin instead of swapping the whole screen. */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={load} tintColor="transparent" />
        }
      >
        {loading ? (
          <FeedSkeleton />
        ) : error ? (
          <EmptyState title="Could not load feed" hint={error} icon="alert-circle" />
        ) : dayKeys.length === 0 ? (
          <NotebookEmpty
            title="No activity yet"
            hint="A blank page — your training, nutrition, and recovery entries will land here."
          />
        ) : (
          <>
            {digestMode
              ? // Weekly digest: only this week's days, all collapsed by default.
                dayKeys
                  .filter((dk) => grouped.get(dk)!.some((e) => withinWeek(e.entryDate)))
                  .map((dk) => (
                    <DaySection
                      key={dk}
                      label={dayLabel(dk)}
                      entries={grouped.get(dk) ?? []}
                      defaultExpanded={false}
                    />
                  ))
              : dayKeys.map((dk) => (
                  <DaySection key={dk} label={dayLabel(dk)} entries={grouped.get(dk) ?? []} />
                ))}
          </>
        )}
      </ScrollView>
      <KettlebellIndicator active={loading} top={8} />
    </Screen>
  );
}

function DaySection({
  label,
  entries,
  defaultExpanded = true,
}: {
  label: string;
  entries: TimelineEntry[];
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  return (
    <View style={styles.daySection}>
      <Pressable
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setExpanded((e) => !e);
        }}
        hitSlop={8}
        style={styles.dayHeader}
      >
        <Text style={styles.dayLabel}>{label}</Text>
        <View style={styles.dayMeta}>
          <Text style={styles.dayCount}>{entries.length}</Text>
          <Feather name={expanded ? "chevron-up" : "chevron-down"} size={16} color={colors.muted} />
        </View>
      </Pressable>

      {expanded ? (
        <View style={styles.dayEntries}>
          {entries.map((e) => {
            const note = describeEntry(e);
            return (
              <View key={e.id} style={styles.entry}>
                <View style={[styles.entryAccent, { backgroundColor: note.accentColor }]} />
                <View style={styles.entryContent}>
                  <Text style={styles.entryRaw}>{note.raw}</Text>
                  {note.annotation ? (
                    <Text style={styles.entryAnnotation}>{note.annotation}</Text>
                  ) : null}
                  {(() => {
                    // Workout entries with a thread get a one-tap history link.
                    if (e.entryType !== "workout") return null;
                    const threadId =
                      typeof e.payload?.threadId === "string" && e.payload.threadId
                        ? e.payload.threadId
                        : null;
                    if (!threadId) return null;
                    return (
                      <Pressable
                        onPress={() => navigation.navigate("WorkoutThread", { threadId })}
                        hitSlop={6}
                        accessibilityRole="link"
                        accessibilityLabel="Open history of this workout"
                        style={({ pressed }) => [styles.threadLink, pressed && { opacity: 0.6 }]}
                      >
                        <Feather name="clock" size={12} color={colors.accent} />
                        <Text style={styles.threadLinkText}>History of this workout</Text>
                      </Pressable>
                    );
                  })()}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  feed: {
    gap: spacing.lg,
  },
  daySection: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: "hidden",
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  dayHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
  },
  dayLabel: {
    color: colors.text,
    fontSize: typeScale.subheading,
    fontWeight: "600",
  },
  dayMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  dayCount: {
    color: colors.muted,
    fontSize: typeScale.tiny,
  },
  dayEntries: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.xs,
  },
  entry: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  entryAccent: {
    display: "none",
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
    color: colors.textSoft,
    fontSize: typeScale.small,
    lineHeight: 18,
  },
  threadLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    paddingVertical: 3,
  },
  threadLinkText: { color: colors.accent, fontSize: typeScale.tiny, fontWeight: "700" },
});

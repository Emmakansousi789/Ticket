import React, { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { api } from "../api/client";
import type { WorkoutThreadHistory } from "../api/types";
import { AppHeader } from "../components/AppHeader";
import { Card, EmptyState, ErrorBanner, Muted, Screen } from "../components/ui";
import { ProgressStory } from "../components/ProgressStory";
import { colors, radius, spacing, type as typeScale } from "../theme";
import type { RootStackParamList } from "../navigation/types";
import { errorMessage } from "../lib/errors";

type Props = NativeStackScreenProps<RootStackParamList, "WorkoutThread">;

function formatSessionDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * Chronological history of a workout thread: every logged session of the same
 * core workout, newest first, with the movement/weight/time summary so the
 * progression between sessions is visible at a glance.
 */
export function WorkoutThreadScreen({ route }: Props) {
  const { threadId } = route.params;
  const [data, setData] = useState<WorkoutThreadHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        setLoading(true);
        setError(null);
        try {
          const res = await api<WorkoutThreadHistory>(`/workouts/threads/${threadId}`);
          if (alive) setData(res);
        } catch (err) {
          if (alive) setError(errorMessage(err, "Could not load history"));
        } finally {
          if (alive) setLoading(false);
        }
      })();
      return () => {
        alive = false;
      };
    }, [threadId]),
  );

  return (
    <Screen>
      <AppHeader title={data?.thread.name ?? "Workout history"} />
      {loading ? (
        <Muted>Loading…</Muted>
      ) : error || !data ? (
        <ErrorBanner message={error ?? "Workout history not found"} />
      ) : data.members.length === 0 ? (
        <EmptyState
          title="No sessions yet"
          icon="activity"
          hint="Log this workout again and your sessions will thread together here."
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          <ProgressStory members={data.members} />
          <Muted>
            {data.members.length} session{data.members.length === 1 ? "" : "s"} of the same workout
          </Muted>
          {data.members.map((m, i) => {
            const prev = i > 0 ? (data.members[i - 1] ?? null) : null;
            return <SessionCard key={m.id} member={m} previous={prev} />;
          })}
        </ScrollView>
      )}
    </Screen>
  );
}

function SessionCard({
  member,
  previous,
}: {
  member: WorkoutThreadHistory["members"][number];
  previous: WorkoutThreadHistory["members"][number] | null;
}) {
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headLeft}>
          <Text style={styles.date}>{formatSessionDate(member.completedAt)}</Text>
          {member.title ? <Text style={styles.title}>{member.title}</Text> : null}
        </View>
        {previous ? <Pill label={sessionLabel(member, previous)} /> : <Pill label="Session 1" />}
      </View>
      {member.movements.map((line, i) => (
        <Text key={`${member.id}-${i}`} style={styles.movementLine}>
          {line}
        </Text>
      ))}
      {member.notes ? <Muted>{member.notes}</Muted> : null}
    </Card>
  );
}

function sessionLabel(
  member: WorkoutThreadHistory["members"][number],
  previous: WorkoutThreadHistory["members"][number],
): string {
  return member.completedAt && previous.completedAt && member.completedAt < previous.completedAt
    ? "Earlier"
    : "Session";
}

function Pill({ label }: { label: string }) {
  return <Text style={styles.pill}>{label}</Text>;
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.sm,
    paddingVertical: spacing.md,
  },
  head: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
    gap: spacing.sm,
  },
  headLeft: { flexShrink: 1, gap: 2 },
  date: { color: colors.muted, fontSize: typeScale.small },
  title: { color: colors.text, fontSize: typeScale.body, fontWeight: "700" },
  movementLine: {
    color: colors.text,
    fontSize: typeScale.small,
    lineHeight: 20,
    borderLeftWidth: 2,
    borderLeftColor: colors.hairline,
    paddingLeft: spacing.sm,
    marginVertical: 1,
  },
  pill: {
    color: colors.accent,
    fontSize: typeScale.tiny,
    fontWeight: "700",
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    overflow: "hidden",
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
});

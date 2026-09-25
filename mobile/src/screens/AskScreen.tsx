import React, { useCallback, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { api, ApiError } from "../api/client";
import type { QueryResult, TimelineEntry } from "../api/types";
import { AppHeader } from "../components/AppHeader";
import { QueryBar } from "../components/chat";
import { Button, Card, EmptyState, ErrorBanner, Muted, Screen } from "../components/ui";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";
import type { RootStackParamList } from "../navigation/types";

type Qa = { id: number; question: string; answer: string; sources: number };

let qaId = 0;

const SUGGESTIONS: Array<{ icon: React.ComponentProps<typeof Feather>["name"]; text: string }> = [
  { icon: "award", text: "What's my PR on clean and jerk?" },
  { icon: "moon", text: "How's my sleep been this week?" },
  { icon: "trending-up", text: "Am I getting stronger on squats?" },
  { icon: "calendar", text: "What did I log last Tuesday?" },
];

export function AskScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [history, setHistory] = useState<Qa[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noKey, setNoKey] = useState(false);

  const ask = useCallback(
    async (q: string) => {
      const trimmed = q.trim();
      if (!trimmed || loading) return;
      setError(null);
      setNoKey(false);
      setLoading(true);
      try {
        const res = await api<QueryResult>("/ai/query", {
          method: "POST",
          body: { question: trimmed },
        });
        const total = res.sourcesSummary?.total ?? res.sources.length;
        setHistory((h) => [
          { id: ++qaId, question: trimmed, answer: res.answer, sources: total },
          ...h,
        ]);
      } catch (err) {
        if (err instanceof ApiError && err.code === "NO_AI_KEY") {
          setNoKey(true);
        } else {
          setError(err instanceof ApiError ? err.message : "Could not answer that");
        }
      } finally {
        setLoading(false);
      }
    },
    [loading],
  );

  const usePrompt = (s: string) => {
    void ask(s);
  };

  const renderChip = (item: {
    icon: React.ComponentProps<typeof Feather>["name"];
    text: string;
  }) => {
    const { icon, text } = item;
    return (
      <Pressable
        key={text}
        onPress={() => usePrompt(text)}
        hitSlop={8}
        style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
      >
        <Feather name={icon} size={13} color={colors.accent} />
        <Text style={styles.chipText}>{text}</Text>
      </Pressable>
    );
  };

  return (
    <Screen>
      <AppHeader title="Ask" />

      {/* Hero: the ask input is always visible and impossible to miss. */}
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>Ask your history anything</Text>
        <Text style={styles.heroHint}>
          Answers come from your own logs — PRs, workouts, macros, sleep.
        </Text>
        <QueryBar onSubmit={ask} loading={loading} />
      </View>

      {error ? <ErrorBanner message={error} /> : null}

      {noKey ? (
        <Card style={styles.noKeyCard}>
          <View style={styles.noKeyRow}>
            <Feather name="key" size={16} color={colors.accent} />
            <Text style={styles.noKeyText}>Add your AI key to use this</Text>
          </View>
          <Muted>
            Bring your own provider key (Gemini, OpenAI, or Claude) in Account Settings.
          </Muted>
          <Button label="Add AI key" onPress={() => navigation.navigate("Account")} icon="key" />
        </Card>
      ) : null}

      {history.length > 0 ? (
        <FlatList
          data={history}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <Card style={styles.answerCard}>
              <Text style={styles.q}>{item.question}</Text>
              <Text style={styles.a}>{item.answer}</Text>
              <Muted>Based on {item.sources} entries · AI-generated</Muted>
            </Card>
          )}
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          <Text style={styles.section}>Try asking</Text>
          <View style={styles.chips}>{SUGGESTIONS.map(renderChip)}</View>
          <RecentInsights />
        </ScrollView>
      )}
    </Screen>
  );
}

/** Below the input: the last few things on your timeline. */
function RecentInsights() {
  const [entries, setEntries] = useState<TimelineEntry[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await api<{ entries: TimelineEntry[] }>("/timeline?limit=5");
      setEntries(res.entries);
    } catch {
      // leave last-known list
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <>
      <Text style={styles.section}>Recent timeline</Text>
      {entries.length === 0 ? (
        <EmptyState
          title="Nothing on your timeline yet"
          hint="Log a workout to start building insights."
        />
      ) : (
        entries.map((e) => (
          <Card key={e.id} style={styles.insightCard}>
            <View style={styles.insightRow}>
              <Text style={styles.insightType}>{describeEntry(e)}</Text>
              <Text style={styles.insightDate}>{e.entryDate.slice(5)}</Text>
            </View>
          </Card>
        ))
      )}
    </>
  );
}

function describeEntry(e: TimelineEntry): string {
  const p = e.payload ?? {};
  switch (e.entryType) {
    case "workout":
      return typeof p.title === "string" && p.title ? p.title : "Workout";
    case "macros":
      return typeof p.calories === "number" ? `Macros · ${p.calories} cal` : "Macros";
    case "sleep":
      return "Sleep";
    case "recovery":
      return "Recovery";
    case "strain":
      return "Strain";
    case "stress":
      return "Stress";
    case "activity":
      return "Activity";
    default:
      return typeof p.text === "string" ? p.text.slice(0, 60) : "Note";
  }
}

const styles = StyleSheet.create({
  hero: {
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  heroTitle: {
    color: colors.text,
    fontSize: typeScale.heading,
    fontFamily: fonts.sans,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  heroHint: {
    color: colors.muted,
    fontSize: typeScale.small,
    marginBottom: spacing.xs,
  },
  noKeyCard: { marginBottom: spacing.md },
  noKeyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  noKeyText: { color: colors.text, fontSize: typeScale.body, fontWeight: "700" },
  list: { paddingTop: spacing.sm },
  q: { color: colors.text, fontSize: typeScale.body, fontWeight: "600", marginBottom: spacing.xs },
  a: { color: colors.text, fontSize: typeScale.body, lineHeight: 22, marginBottom: spacing.sm },
  section: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontFamily: fonts.sans,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  chipPressed: { opacity: 0.7, borderColor: colors.borderSubtle },
  chipText: { color: colors.text, fontSize: typeScale.small },
  answerCard: { marginBottom: spacing.sm },
  insightCard: { marginBottom: spacing.sm },
  insightRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  insightType: { color: colors.text, fontSize: typeScale.body, fontWeight: "600", flexShrink: 1 },
  insightDate: { color: colors.muted, fontSize: typeScale.tiny, marginLeft: spacing.sm },
});

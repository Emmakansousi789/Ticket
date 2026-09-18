import React, { useCallback, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { api, ApiError } from "../api/client";
import type { Goal, LogResult, ParsedEntry, Progression, Pr, TimelineEntry } from "../api/types";
import { InputBar, type ChatMessage } from "../components/chat";
import { AppHeader } from "../components/AppHeader";
import { WelcomeCard } from "../components/WelcomeCard";
import { ConnectWatchCard } from "../components/ConnectWatchCard";
import { DailySummary } from "../components/DailySummary";
import { RepeatChips } from "../components/RepeatChips";
import { PrCelebration } from "../components/PrCelebration";
import { pickRepeatSuggestions, type RepeatSuggestion } from "../lib/logSuggestions";
import { buildWeeklyRecap } from "../lib/weeklyRecap";
import { WeeklyRecapCard } from "../components/WeeklyRecapCard";
import { Button, Card, ErrorBanner, Muted, Screen } from "../components/ui";
import { pickPhoto, startRecording, stopRecording } from "../lib/media";
import { offlineStore } from "../lib/fileStore";
import { enqueueItem, newItemId } from "../lib/offlineQueue";
import { categorizeLogInput } from "../lib/structuredParse";
import { formatPr } from "../lib/formatters";
import { haptics } from "../lib/haptics";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";
import type { RootStackParamList } from "../navigation/types";
import { useAuth } from "../auth/AuthContext";
import { useLocalModel } from "../ai/ModelContext";
import { errorMessage } from "../lib/errors";

let msgId = 0;
const nextId = () => `m${++msgId}`;

type Source = "ai_chat" | "ai_voice" | "ai_image";

type PendingConfirm = {
  entry: ParsedEntry;
  confidence: number;
  reasons: string[];
  source: Source;
};

const TICKET_REFUSAL =
  "I am Ticket's training intelligence engine. I can only assist with your workouts, macros, wearable metrics, and athletic progression.";

const GREETING: ChatMessage = {
  id: nextId(),
  role: "ai",
  text: "Hey — tell me what you did, ate, or how you're feeling. I'll file it on the right day.",
};

export function LogScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const {
    parseText,
    status: modelStatus,
    progress: modelProgress,
    startDownload,
  } = useLocalModel();
  const scrollRef = useRef<ScrollView>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [todayEntryCount, setTodayEntryCount] = useState<number | null>(null);
  const [repeatDraft, setRepeatDraft] = useState<string | undefined>(undefined);
  const [celebration, setCelebration] = useState<Pr[]>([]);
  const lastSource = useRef<Source>("ai_chat");

  const onSummaryLoaded = useCallback((count: number) => setTodayEntryCount(count), []);

  // Recent workouts for one-tap repeat logging. Recomputed when the summary
  // reloads (it already refreshes the timeline on focus). We reuse the same
  // fetch via a lightweight keyed state set by DailySummary's onLoaded chain —
  // but DailySummary doesn't expose entries, so fetch a slim window directly.
  const [repeats, setRepeats] = useState<RepeatSuggestion[]>([]);
  const [recap, setRecap] = useState<ReturnType<typeof buildWeeklyRecap> | null>(null);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        try {
          const from = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
          const [res, prsRes] = await Promise.all([
            api<{ entries: TimelineEntry[] }>(`/timeline?from=${from}&limit=50`),
            api<{ prs: Pr[] }>("/prs").catch(() => ({ prs: [] as Pr[] })),
          ]);
          if (alive) {
            setRepeats(pickRepeatSuggestions(res.entries));
            setRecap(buildWeeklyRecap(res.entries, prsRes.prs));
          }
        } catch {
          // Suggestions are optional chrome — ignore failures.
        }
      })();
      return () => {
        alive = false;
      };
    }, []),
  );

  const push = useCallback((role: "user" | "ai", text: string) => {
    setMessages((m) => [...m, { id: nextId(), role, text }]);
  }, []);

  // Save an already-parsed entry via /ai/confirm.
  const saveConfirmed = useCallback(
    async (entry: ParsedEntry, confidence: number, source: Source) => {
      const res = await api<{
        status: "saved";
        prs: Pr[];
        progressions: Progression[];
        goalHits: Goal[];
      }>("/ai/confirm", { method: "POST", body: { entry, source, confidence } });
      push(
        "ai",
        describeSaved({
          status: "saved",
          entry,
          prs: res.prs,
          progressions: res.progressions,
          goalHits: res.goalHits ?? [],
        }),
      );
      // Haptic reward on PRs, progressions, or goal hits
      if (res.prs.length > 0 || res.progressions.length > 0 || (res.goalHits ?? []).length > 0) {
        haptics.success();
      }
      // Celebration banner on PRs (auto-dismisses)
      if (res.prs.length > 0) setCelebration(res.prs);
    },
    [push],
  );

  const submitLog = useCallback(
    async (payload: Record<string, unknown>, source: Source, echo: string) => {
      setError(null);
      setBusy(true);
      push("user", echo);
      try {
        if (source === "ai_chat" && typeof payload.text === "string") {
          const local = await parseText(payload.text, user?.unitPreference ?? "metric");
          if (local) {
            if (local.status === "ok") {
              await saveConfirmed(local.entry, local.confidence, source);
              return;
            }
            if (local.status === "needs_confirmation") {
              lastSource.current = source;
              setPending({
                entry: local.entry,
                confidence: local.confidence,
                reasons: local.reasons,
                source,
              });
              push("ai", "Got it — just confirm a couple details below.");
              return;
            }
            if (local.status === "rejected") {
              push(
                "ai",
                local.code === "OUT_OF_DOMAIN"
                  ? TICKET_REFUSAL
                  : local.reason || "I couldn't quite parse that. Try rephrasing.",
              );
              return;
            }
            push("ai", "I couldn't quite parse that. Try rephrasing with more detail.");
            return;
          }
        }

        const res = await api<LogResult>("/ai/log", { method: "POST", body: payload });
        if (res.status === "saved") {
          push("ai", describeSaved(res));
        } else {
          lastSource.current = source;
          setPending({
            entry: res.entry,
            confidence: res.confidence,
            reasons: res.reasons,
            source,
          });
          push("ai", "Got it — just confirm a couple details below.");
        }
      } catch (err) {
        if (err instanceof TypeError || (err instanceof ApiError && err.status >= 500)) {
          const rawText = typeof payload.text === "string" ? payload.text : null;
          await enqueueItem(offlineStore, {
            id: newItemId(),
            kind: "journal_draft",
            createdAt: new Date().toISOString(),
            payload: {
              ...payload,
              structured: rawText ? categorizeLogInput(rawText) : null,
            },
          });
          push("ai", "Saved offline — I'll file this once you're back online.");
        } else {
          const msg =
            err instanceof ApiError && err.code === "AMBIGUOUS_INPUT"
              ? "I couldn't quite parse that. Try rephrasing with more detail."
              : err instanceof ApiError
                ? err.message
                : "Something went wrong. Try again.";
          push("ai", msg);
        }
      } finally {
        setBusy(false);
      }
    },
    [parseText, push, saveConfirmed, user?.unitPreference],
  );

  const onSend = useCallback((text: string) => submitLog({ text }, "ai_chat", text), [submitLog]);

  const onMic = useCallback(async () => {
    setError(null);
    if (recording) {
      setRecording(false);
      setBusy(true);
      try {
        const audio = await stopRecording();
        if (audio) await submitLog({ audio }, "ai_voice", "🎤 voice note");
      } catch (err) {
        setError(errorMessage(err, "Voice recording failed"));
      } finally {
        setBusy(false);
      }
    } else {
      try {
        await startRecording();
        setRecording(true);
      } catch (err) {
        setError(errorMessage(err, "Microphone unavailable"));
      }
    }
  }, [recording, submitLog]);

  const onPhoto = useCallback(
    async (clarifyingText: string) => {
      setError(null);
      setBusy(true);
      try {
        const photo = await pickPhoto();
        if (!photo) return;
        await submitLog(
          { image: photo, clarifyingText: clarifyingText || undefined },
          "ai_image",
          "📷 photo" + (clarifyingText ? ` — "${clarifyingText}"` : ""),
        );
      } catch (err) {
        setError(errorMessage(err, "Photo upload failed"));
      } finally {
        setBusy(false);
      }
    },
    [submitLog],
  );

  const confirm = useCallback(async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await saveConfirmed(pending.entry, pending.confidence, pending.source);
      setPending(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }, [pending, saveConfirmed]);

  const updateDate = useCallback((date: string) => {
    setPending((p) => (p ? { ...p, entry: { ...p.entry, entryDate: date } } : p));
  }, []);

  return (
    <Screen>
      <AppHeader title="Log" />

      {modelStatus === "downloading" ? (
        <DownloadBanner progress={modelProgress} onRetry={startDownload} />
      ) : null}

      <WelcomeCard />

      {/* Day-one: no entries yet + no wearable connected → nudge to connect a watch */}
      {todayEntryCount === 0 ? <ConnectWatchCard /> : null}

      {error ? <ErrorBanner message={error} /> : null}

      <PrCelebration prs={celebration} onDone={() => setCelebration([])} />

      {/* Unified scrollable area: DailySummary at top, chat messages below */}
      <ScrollView
        ref={scrollRef}
        style={styles.content}
        contentContainerStyle={styles.scrollContent}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        showsVerticalScrollIndicator={false}
      >
        <DailySummary onLoaded={onSummaryLoaded} />

        {recap ? <WeeklyRecapCard recap={recap} /> : null}

        {messages.map((m) =>
          m.role === "user" ? (
            <View key={m.id} style={styles.userWrap}>
              <Text style={styles.userText}>{m.text}</Text>
            </View>
          ) : (
            <View key={m.id} style={styles.aiWrap}>
              <View style={styles.aiAccent} />
              <Text style={styles.aiText}>{m.text}</Text>
            </View>
          ),
        )}

        {pending ? (
          <ConfirmCard
            entry={pending.entry}
            reasons={pending.reasons}
            date={pending.entry.entryDate}
            onDate={updateDate}
            onConfirm={confirm}
            onCancel={() => setPending(null)}
            busy={busy}
          />
        ) : null}
      </ScrollView>

      {/* Input bar always visible at the bottom */}
      <RepeatChips
        suggestions={repeats}
        onPress={(s: RepeatSuggestion) => setRepeatDraft(`${s.text} `)}
      />
      <InputBar
        onSend={onSend}
        onMic={onMic}
        onPhoto={onPhoto}
        recording={recording}
        disabled={busy}
        draft={repeatDraft}
      />
    </Screen>
  );
}

/* ─── Sub-components ─── */

function DownloadBanner({ progress, onRetry }: { progress: number; onRetry: () => void }) {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <Card style={styles.download}>
      <View style={styles.downloadRow}>
        <Feather name="download-cloud" size={15} color={colors.accent} />
        <Text style={styles.downloadText}>Preparing offline training notes…</Text>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${pct}%` }]} />
      </View>
      <Text onPress={onRetry} style={styles.downloadLink}>
        Retry
      </Text>
    </Card>
  );
}

function ConfirmCard({
  entry,
  reasons,
  date,
  onDate,
  onConfirm,
  onCancel,
  busy,
}: {
  entry: ParsedEntry;
  reasons: string[];
  date: string;
  onDate: (d: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  busy: boolean;
}) {
  return (
    <Card style={styles.confirm}>
      <Text style={styles.confirmTitle}>Confirm this entry</Text>
      <Muted>{summarizeEntry(entry)}</Muted>

      <Text style={styles.dateLabel}>Date</Text>
      <View style={styles.dateChips}>
        {recentDates().map((d) => (
          <Pressable
            key={d.value}
            onPress={() => onDate(d.value)}
            hitSlop={6}
            style={({ pressed }) => [
              styles.dateChip,
              date === d.value && styles.dateChipActive,
              pressed && { opacity: 0.7 },
            ]}
          >
            <Text style={[styles.dateChipText, date === d.value && styles.dateChipTextActive]}>
              {d.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {reasons.length > 0 ? (
        <View style={styles.reasons}>
          {reasons.map((r) => (
            <Text key={r} style={styles.reason}>
              • {r}
            </Text>
          ))}
        </View>
      ) : null}

      <View style={styles.confirmRow}>
        <Button label="Discard" onPress={onCancel} variant="secondary" />
        <Button label="Confirm" onPress={onConfirm} loading={busy} />
      </View>
    </Card>
  );
}

function recentDates(): Array<{ label: string; value: string }> {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const today = fmt(now);
  const yesterday = fmt(new Date(now.getTime() - 86_400_000));
  const twoDays = fmt(new Date(now.getTime() - 2 * 86_400_000));
  return [
    { label: "Today", value: today },
    { label: "Yesterday", value: yesterday },
    { label: twoDays, value: twoDays },
  ];
}

/* ─── Helpers ─── */

function summarizeEntry(entry: ParsedEntry): string {
  if (entry.entryType === "workout") {
    const sets = entry.parts.reduce((n, p) => n + p.sets.length, 0);
    return `${entry.title ?? "Workout"} · ${entry.parts.length} part${entry.parts.length === 1 ? "" : "s"} · ${sets} movement${sets === 1 ? "" : "s"}`;
  }
  if (entry.entryType === "macros") {
    const bits = [
      entry.calories ? `${entry.calories} cal` : null,
      entry.proteinG ? `${entry.proteinG}g P` : null,
      entry.carbsG ? `${entry.carbsG}g C` : null,
      entry.fatG ? `${entry.fatG}g F` : null,
    ].filter(Boolean);
    return `Macros · ${bits.join(" · ") || "no values"}`;
  }
  return `Note · ${entry.text.slice(0, 80)}`;
}

function describeSaved(res: LogResult & { status: "saved" }): string {
  const { entry, prs, progressions, goalHits } = res;
  const date = entry.entryDate;
  const base =
    entry.entryType === "workout"
      ? `Logged ${entry.title ?? "workout"} for ${date}.`
      : entry.entryType === "macros"
        ? `Logged macros for ${date}.`
        : `Noted for ${date}.`;

  const extras: string[] = [];
  for (const pr of prs) extras.push(`PR: ${pr.movement} ${formatPr(pr)}`);
  for (const p of progressions)
    extras.push(`Upgrade: ${p.fromMovement ?? "baseline"} → ${p.toMovement ?? "harder variation"}`);
  for (const g of goalHits ?? []) extras.push(`Goal: ${g.name} — achieved!`);
  return extras.length ? `${base}\n${extras.join("\n")}` : base;
}

/* ─── Styles ─── */

const styles = StyleSheet.create({
  content: { flex: 1 },
  scrollContent: { paddingBottom: spacing.sm },
  download: { marginBottom: spacing.sm },
  downloadRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  downloadText: { color: colors.text, fontSize: typeScale.small, fontFamily: fonts.sans },
  downloadLink: { color: colors.accent, fontSize: typeScale.tiny, marginTop: spacing.xs },
  progressTrack: {
    height: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: colors.accent, borderRadius: radius.sm },
  /* Chat messages — inline in the unified scroll */
  userWrap: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    backgroundColor: colors.accentSoft,
    borderRadius: radius.lg,
    borderBottomRightRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.sm,
  },
  userText: {
    color: colors.text,
    fontSize: typeScale.body,
    lineHeight: 22,
  },
  aiWrap: {
    alignSelf: "flex-start",
    maxWidth: "90%",
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    overflow: "hidden",
    marginTop: spacing.sm,
  },
  aiAccent: {
    display: "none",
  },
  aiText: {
    flex: 1,
    color: colors.text,
    fontSize: typeScale.body,
    lineHeight: 22,
  },
  /* Confirm card */
  confirm: { borderColor: colors.accent, marginTop: spacing.sm },
  confirmTitle: {
    color: colors.rustDeep,
    fontSize: typeScale.body,
    fontFamily: fonts.sans,
    fontWeight: "700",
    marginBottom: spacing.xs,
  },
  dateLabel: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    textTransform: "uppercase",
    letterSpacing: 0.3,
    fontWeight: "600",
  },
  dateChips: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  dateChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
  },
  dateChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  dateChipText: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontWeight: "600",
  },
  dateChipTextActive: {
    color: colors.onAccent,
  },
  reasons: { marginTop: spacing.sm, gap: 2 },
  reason: { color: colors.muted, fontSize: typeScale.tiny },
  confirmRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
});

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  View,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from "@react-navigation/native-stack";
import { Feather } from "@expo/vector-icons";
import { api, ApiError } from "../api/client";
import type {
  ClientLogsPage,
  ClientOverview,
  ClientTimelineEntry,
  CoachNote,
  Pr,
  WorkoutSetDetail,
} from "../api/types";
import { Card, EmptyState, ErrorBanner, LoadingState, Muted, Pill, Screen } from "../components/ui";
import { SwipeableRow } from "../components/SwipeableRow";
import { RequireBiometrics } from "../security/BiometricGate";
import { offlineStore } from "../lib/fileStore";
import { formatPr, HEALTH_TYPES } from "../lib/formatters";
import { formatWeight, type UnitPreference } from "../lib/units";
import { useUnitPreference } from "../lib/useUnitPreference";
import { enqueueItem, newItemId } from "../lib/offlineQueue";
import { GoalCard } from "../components/goals";
import { colors, radius, spacing, type as typeScale } from "../theme";
import type { RootStackParamList } from "../navigation/types";
import { errorMessage } from "../lib/errors";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type Props = NativeStackScreenProps<RootStackParamList, "ClientDetail">;

type ClientMeta = { client: { displayName: string; email: string } };
type Section = "overview" | "journal" | "goals" | "notes";
type JournalFilter = "all" | "workout" | "macros" | "health";

const SECTIONS: Array<{ key: Section; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "journal", label: "Journal" },
  { key: "goals", label: "Goals" },
  { key: "notes", label: "Notes" },
];

const JOURNAL_FILTERS: Array<{ key: JournalFilter; label: string }> = [
  { key: "all", label: "All" },
  { key: "workout", label: "Workouts" },
  { key: "macros", label: "Macros" },
  { key: "health", label: "Health" },
];

function matchesJournalFilter(entryType: string, filter: JournalFilter): boolean {
  if (filter === "all") return true;
  if (filter === "workout") return entryType === "workout";
  if (filter === "macros") return entryType === "macros";
  return HEALTH_TYPES.includes(entryType);
}

export function ClientDetailScreen({ route }: Props) {
  const { clientId } = route.params;
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [name, setName] = useState("Client");
  const [email, setEmail] = useState("");
  const [overview, setOverview] = useState<ClientOverview | null>(null);
  const [logs, setLogs] = useState<ClientLogsPage | null>(null);
  const [notes, setNotes] = useState<CoachNote[]>([]);
  const [section, setSection] = useState<Section>("overview");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [journalFilter, setJournalFilter] = useState<JournalFilter>("all");
  const [safetyBusy, setSafetyBusy] = useState(false);

  const reportClient = useCallback(async () => {
    if (safetyBusy) return;
    setSafetyBusy(true);
    try {
      await api<{ reportId: string; status: string }>("/moderation/reports", {
        method: "POST",
        body: {
          targetUserId: clientId,
          contentType: "profile",
          reason: "other",
          details: "Reported from the connected client profile",
        },
      });
      Alert.alert("Report received", "Thanks. The Ticket team will review this report.");
    } catch (err) {
      Alert.alert("Could not report", err instanceof ApiError ? err.message : "Please try again.");
    } finally {
      setSafetyBusy(false);
    }
  }, [clientId, safetyBusy]);

  const blockClient = useCallback(async () => {
    if (safetyBusy) return;
    setSafetyBusy(true);
    try {
      await api<{ ok: boolean }>(`/moderation/blocks/${clientId}`, { method: "POST" });
      Alert.alert("Account blocked", "This connection is now blocked and the profile will close.", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    } catch (err) {
      Alert.alert("Could not block", err instanceof ApiError ? err.message : "Please try again.");
    } finally {
      setSafetyBusy(false);
    }
  }, [clientId, safetyBusy]);

  const openSafetyMenu = useCallback(() => {
    Alert.alert("Client safety", "Choose an action for this connected account.", [
      { text: "Cancel", style: "cancel" },
      { text: "Report profile", onPress: () => void reportClient() },
      { text: "Block account", style: "destructive", onPress: () => void blockClient() },
    ]);
  }, [blockClient, reportClient]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [meta, overviewRes, logsRes, notesRes] = await Promise.all([
          api<ClientMeta>(`/coach/clients/${clientId}`),
          api<ClientOverview>(`/coach/clients/${clientId}/overview`),
          api<ClientLogsPage>(`/coach/clients/${clientId}/logs?limit=50&offset=0`),
          api<{ notes: CoachNote[] }>(`/coach/clients/${clientId}/notes`),
        ]);
        setName(meta.client.displayName);
        setEmail(meta.client.email);
        setOverview(overviewRes);
        setLogs(logsRes);
        setNotes(notesRes.notes);
      } catch (err) {
        setError(errorMessage(err, "Could not load client"));
      } finally {
        setLoading(false);
      }
    })();
  }, [clientId]);

  const addNote = useCallback(
    async (body: string): Promise<"saved" | "offline"> => {
      try {
        const res = await api<{ note: CoachNote }>(`/coach/clients/${clientId}/notes`, {
          method: "POST",
          body: { body },
        });
        // The server merges same-day notes, so replace (don't duplicate) by id.
        setNotes((ns) => [res.note, ...ns.filter((n) => n.id !== res.note.id)]);
        return "saved";
      } catch (err) {
        // Offline or server down — persist locally so the note isn't lost.
        if (err instanceof TypeError || (err instanceof ApiError && err.status >= 500)) {
          await enqueueItem(offlineStore, {
            id: newItemId(),
            kind: "coach_note",
            createdAt: new Date().toISOString(),
            payload: { clientId, body },
          });
          return "offline";
        }
        throw err;
      }
    },
    [clientId],
  );

  const updateNote = useCallback(
    async (noteId: string, body: string) => {
      await api<{ note: CoachNote }>(`/coach/clients/${clientId}/notes/${noteId}`, {
        method: "PATCH",
        body: { body },
      });
      setNotes((ns) => ns.map((n) => (n.id === noteId ? { ...n, body } : n)));
    },
    [clientId],
  );

  const deleteNote = useCallback(
    async (noteId: string) => {
      await api<{ ok: boolean }>(`/coach/clients/${clientId}/notes/${noteId}`, {
        method: "DELETE",
      });
      setNotes((ns) => ns.filter((n) => n.id !== noteId));
    },
    [clientId],
  );

  const loadMore = async () => {
    if (!logs || !logs.hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await api<ClientLogsPage>(
        `/coach/clients/${clientId}/logs?limit=50&offset=${logs.entries.length}`,
      );
      setLogs({ ...res, entries: [...logs.entries, ...res.entries] });
    } catch (err) {
      setError(errorMessage(err, "Could not load more"));
    } finally {
      setLoadingMore(false);
    }
  };

  const openJournal = (filter: JournalFilter) => {
    setJournalFilter(filter);
    setSection("journal");
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  };

  const openGoals = () => {
    setSection("goals");
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  };

  const openThread = (threadId: string) => {
    navigation.navigate("WorkoutThread", { threadId });
  };

  return (
    <RequireBiometrics>
      <Screen>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <Text style={styles.heading}>{name}</Text>
            {email ? <Muted>{email}</Muted> : null}
          </View>
          <Pressable
            onPress={openSafetyMenu}
            disabled={safetyBusy}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Client safety actions"
            style={({ pressed }) => [styles.safetyButton, pressed && styles.pressed]}
          >
            <Feather name="shield" size={16} color={colors.muted} />
          </Pressable>
        </View>

        <View style={styles.segment}>
          {SECTIONS.map((s) => (
            <Pressable
              key={s.key}
              onPress={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setSection(s.key);
              }}
              style={[styles.segmentPill, section === s.key && styles.segmentPillActive]}
            >
              <Text style={[styles.segmentText, section === s.key && styles.segmentTextActive]}>
                {s.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {error ? <ErrorBanner message={error} /> : null}
        {loading ? (
          <LoadingState label="Loading client notebook…" />
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
            {section === "overview" ? (
              <Overview overview={overview} onOpenJournal={openJournal} onOpenGoals={openGoals} />
            ) : section === "goals" ? (
              <GoalsSection overview={overview} />
            ) : section === "notes" ? (
              <NotesSection
                notes={notes}
                onAdd={addNote}
                onUpdate={updateNote}
                onDelete={deleteNote}
              />
            ) : (
              <JournalSection
                logs={logs}
                filter={journalFilter}
                setFilter={setJournalFilter}
                onLoadMore={loadMore}
                loadingMore={loadingMore}
                onOpenThread={openThread}
              />
            )}
          </ScrollView>
        )}
      </Screen>
    </RequireBiometrics>
  );
}

/* ─── Notes journal: quick-add bar + expandable note cards ─── */

function NotesSection({
  notes,
  onAdd,
  onUpdate,
  onDelete,
}: {
  notes: CoachNote[];
  onAdd: (body: string) => Promise<"saved" | "offline">;
  onUpdate: (id: string, body: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState(false);
  const [offlineSaved, setOfflineSaved] = useState(false);

  const submit = async () => {
    const text = draft.trim();
    if (!text || adding) return;
    setAdding(true);
    setAddError(false);
    setOfflineSaved(false);
    try {
      const result = await onAdd(text);
      setDraft("");
      if (result === "offline") setOfflineSaved(true);
    } catch {
      setAddError(true);
    } finally {
      setAdding(false);
    }
  };

  return (
    <View>
      {/* Quick-add input bar */}
      <Card style={styles.addCard}>
        <TextInput
          style={styles.addInput}
          value={draft}
          onChangeText={setDraft}
          placeholder="Add a note…"
          placeholderTextColor={colors.muted}
          multiline
          textAlignVertical="top"
        />
        <View style={styles.addBar}>
          {addError ? (
            <Text style={styles.addError}>Couldn't save — try again</Text>
          ) : offlineSaved ? (
            <Text style={styles.offlineSaved}>Saved offline — will sync</Text>
          ) : (
            <Muted>New note</Muted>
          )}
          <Pressable
            onPress={submit}
            disabled={!draft.trim() || adding}
            style={[styles.addBtn, (!draft.trim() || adding) && styles.addBtnDisabled]}
          >
            <Text style={styles.addBtnText}>{adding ? "Saving…" : "Add"}</Text>
          </Pressable>
        </View>
      </Card>

      {notes.length === 0 ? (
        <EmptyState
          title="No notes yet"
          hint="Add a note above to start this client's coaching journal."
        />
      ) : (
        notes.map((n) => <NoteCard key={n.id} note={n} onUpdate={onUpdate} onDelete={onDelete} />)
      )}
    </View>
  );
}

function NoteCard({
  note,
  onUpdate,
  onDelete,
}: {
  note: CoachNote;
  onUpdate: (id: string, body: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState(note.body);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the editor in sync when the note is merged/updated from outside.
  useEffect(() => {
    setDraft(note.body);
  }, [note.body]);

  const scheduleSave = (text: string) => {
    setSaved(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSaving(true);
      try {
        await onUpdate(note.id, text);
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      } catch {
        // non-fatal; keep the local draft
      } finally {
        setSaving(false);
      }
    }, 900);
  };

  const onChangeText = (text: string) => {
    setDraft(text);
    if (text.trim() && text !== note.body) scheduleSave(text);
  };

  const onBlur = () => {
    if (timer.current) clearTimeout(timer.current);
    if (draft.trim() && draft !== note.body) {
      void onUpdate(note.id, draft);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  };

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((e) => !e);
  };

  const remove = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await onDelete(note.id);
    } catch {
      setDeleting(false);
    }
  };

  return (
    <SwipeableRow
      onPress={toggle}
      accessibilityLabel={`${expanded ? "Collapse" : "Expand"} note from ${formatNoteDate(note.createdAt)}`}
      containerStyle={styles.noteSwipeWrap}
      style={styles.noteCard}
      actions={[
        {
          key: "delete",
          label: "Delete",
          icon: "trash-2",
          color: colors.danger,
          onPress: () => void remove(),
        },
      ]}
    >
      {/* Header: date + expand/collapse chevron */}
      <View style={styles.noteHeader}>
        <Text style={styles.noteDate}>{formatNoteDate(note.createdAt)}</Text>
        <Feather name={expanded ? "chevron-up" : "chevron-down"} size={15} color={colors.muted} />
      </View>

      {expanded ? (
        <>
          <TextInput
            style={styles.noteInput}
            value={draft}
            onChangeText={onChangeText}
            onBlur={onBlur}
            placeholder="Write your note…"
            placeholderTextColor={colors.muted}
            multiline
            textAlignVertical="top"
          />
          <View style={styles.noteFooter}>
            <Text style={styles.noteStatus}>
              {saving ? "Saving…" : saved ? "✓ Saved" : "Auto-saves"}
            </Text>
            <Pressable onPress={remove} disabled={deleting} hitSlop={8} style={styles.noteDelete}>
              <Feather name={deleting ? "loader" : "trash-2"} size={15} color={colors.danger} />
            </Pressable>
          </View>
        </>
      ) : (
        <Text style={styles.noteSnippet} numberOfLines={2}>
          {note.body}
        </Text>
      )}
    </SwipeableRow>
  );
}

function formatNoteDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/* ─── Overview / Goals / Journal ─── */

function Overview({
  overview,
  onOpenJournal,
  onOpenGoals,
}: {
  overview: ClientOverview | null;
  onOpenJournal: (filter: JournalFilter) => void;
  onOpenGoals: () => void;
}) {
  const [showAllPrs, setShowAllPrs] = useState(false);
  if (!overview) return <EmptyState title="No data yet" />;
  const workoutCount = overview.recentLogs.filter((e) => e.entryType === "workout").length;
  const macroCount = overview.recentLogs.filter((e) => e.entryType === "macros").length;
  const activeGoals = overview.goals.filter((g) => g.status === "active").length;
  const achievedGoals = overview.goals.filter((g) => g.status === "achieved").length;

  const recovery = avg(
    overview.recoveryTrend
      .filter((t) => t.type === "recovery")
      .map((t) => num(t.data.recoveryScore)),
  );
  const sleep = avg(
    overview.recoveryTrend
      .filter((t) => t.type === "sleep")
      .map((t) => num(t.data.score) ?? num(t.data.sleepPerformance)),
  );
  const calories = avg(overview.macroTrend.map((m) => num(m.calories)));

  const prs = showAllPrs ? overview.prs : overview.prs.slice(0, 5);

  return (
    <>
      <View style={styles.tiles}>
        <StatTile
          value={String(workoutCount)}
          label="Workouts · 30d"
          onPress={() => onOpenJournal("workout")}
        />
        <StatTile
          value={String(macroCount)}
          label="Macro logs · 30d"
          onPress={() => onOpenJournal("macros")}
        />
        <StatTile
          value={String(overview.prs.length)}
          label="PRs"
          onPress={() => setShowAllPrs((s) => !s)}
        />
        <StatTile
          value={`${activeGoals} / ${achievedGoals}`}
          label="Active / achieved"
          onPress={onOpenGoals}
        />
      </View>

      <SectionTitle>Trend snapshot</SectionTitle>
      <Card>
        <View style={styles.trendRow}>
          <TrendStat
            label="Avg recovery (14d)"
            value={recovery != null ? `${recovery}%` : "—"}
            onPress={() => onOpenJournal("health")}
          />
          <TrendStat
            label="Avg sleep (14d)"
            value={sleep != null ? `${sleep}` : "—"}
            onPress={() => onOpenJournal("health")}
          />
          <TrendStat
            label="Avg calories (30d)"
            value={calories != null ? String(Math.round(calories)) : "—"}
            onPress={() => onOpenJournal("macros")}
          />
        </View>
      </Card>

      <SectionTitle>Recent PRs</SectionTitle>
      {overview.prs.length === 0 ? (
        <EmptyState title="No PRs yet" />
      ) : (
        prs.map((p) => (
          <Card key={p.id} style={styles.rowCard}>
            <Text style={styles.rowTitle}>{p.movement}</Text>
            <Text style={styles.rowValue}>{formatPr(p)}</Text>
            <Muted>{p.achievedAt.slice(0, 10)}</Muted>
          </Card>
        ))
      )}
      {overview.prs.length > 5 ? (
        <Pressable
          onPress={() => setShowAllPrs((s) => !s)}
          hitSlop={8}
          style={({ pressed }) => [styles.showMore, pressed && styles.pressed]}
        >
          <Text style={styles.showMoreText}>
            {showAllPrs ? "Show fewer" : `Show all ${overview.prs.length} PRs`}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}

function GoalsSection({ overview }: { overview: ClientOverview | null }) {
  const goals = overview?.goals ?? [];
  if (goals.length === 0)
    return <EmptyState title="No goals yet" hint="This client hasn't set any goals." />;
  return (
    <>
      {goals.map((g) => (
        <GoalCard key={g.id} goal={g} />
      ))}
    </>
  );
}

function JournalSection({
  logs,
  filter,
  setFilter,
  onLoadMore,
  loadingMore,
  onOpenThread,
}: {
  logs: ClientLogsPage | null;
  filter: JournalFilter;
  setFilter: (f: JournalFilter) => void;
  onLoadMore: () => void;
  loadingMore: boolean;
  onOpenThread: (threadId: string) => void;
}) {
  const entries = (logs?.entries ?? []).filter((e) => matchesJournalFilter(e.entryType, filter));
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // Weights are stored in kg; show them in the viewer's chosen unit.
  const unitPref = useUnitPreference();

  return (
    <>
      <View style={styles.filterRow}>
        {JOURNAL_FILTERS.map((f) => (
          <Pressable
            key={f.key}
            onPress={() => setFilter(f.key)}
            hitSlop={8}
            style={[styles.filterPill, filter === f.key && styles.filterPillActive]}
          >
            <Text style={[styles.filterText, filter === f.key && styles.filterTextActive]}>
              {f.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {entries.length === 0 ? (
        <EmptyState
          title="Nothing here yet"
          hint={
            filter === "all"
              ? "This client's timeline is empty."
              : `No ${filter} entries logged yet.`
          }
        />
      ) : (
        entries.map((e) => {
          const expanded = expandedId === e.id;
          return (
            <Card key={e.id} style={styles.journalCard}>
              <Pressable
                onPress={() => {
                  LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                  setExpandedId(expanded ? null : e.id);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`${expanded ? "Collapse" : "Expand"} entry from ${e.entryDate}`}
                style={({ pressed }) => [styles.journalHeader, pressed && styles.pressed]}
              >
                <View style={styles.journalHeaderText}>
                  <Text style={styles.journalDate}>{e.entryDate}</Text>
                  <Pill label={e.source.replace(/_/g, " ")} />
                </View>
                <Feather
                  name={expanded ? "chevron-up" : "chevron-down"}
                  size={16}
                  color={colors.muted}
                />
              </Pressable>
              {expanded ? (
                <View style={styles.journalBody}>
                  {renderDetail(e, onOpenThread, unitPref) ?? (
                    <Text style={styles.detailTitle}>{e.entryType.replace(/_/g, " ")}</Text>
                  )}
                </View>
              ) : null}
            </Card>
          );
        })
      )}
      {logs?.hasMore ? (
        <Pressable onPress={onLoadMore} disabled={loadingMore} style={styles.loadMore}>
          <Text style={styles.loadMoreText}>{loadingMore ? "Loading…" : "Load more"}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

function renderDetail(
  e: ClientTimelineEntry,
  onOpenThread: ((threadId: string) => void) | undefined,
  unitPref: UnitPreference,
): React.ReactNode {
  const detail = e.detail;
  if (e.entryType === "workout" && detail?.parts) {
    const title = detail.workout?.title;
    const threadId = detail.workout?.threadId ?? null;
    return (
      <View style={styles.detailBlock}>
        {title ? <Text style={styles.detailTitle}>{title}</Text> : null}
        {detail.parts.map((part) => (
          <View key={part.id} style={styles.part}>
            <Text style={styles.partName}>{part.name ?? part.type}</Text>
            {part.sets.map((s) => (
              <Text key={s.id} style={styles.setLine}>
                {fmtSet(s, unitPref)}
              </Text>
            ))}
          </View>
        ))}
        {threadId && onOpenThread ? (
          <Pressable
            onPress={() => onOpenThread(threadId)}
            hitSlop={6}
            accessibilityRole="link"
            accessibilityLabel="Open history of this workout"
            style={({ pressed }) => [styles.threadLink, pressed && styles.pressed]}
          >
            <Feather name="clock" size={13} color={colors.accent} />
            <Text style={styles.threadLinkText}>History of this workout</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  if (e.entryType === "macros" && detail?.macros) {
    const m = detail.macros;
    const bits = [
      m.calories != null ? `${m.calories} cal` : null,
      m.proteinG != null ? `${m.proteinG}g P` : null,
      m.carbsG != null ? `${m.carbsG}g C` : null,
      m.fatG != null ? `${m.fatG}g F` : null,
    ].filter(Boolean);
    return <Text style={styles.detailTitle}>{bits.join(" · ") || "Macros"}</Text>;
  }
  if (HEALTH_TYPES.includes(e.entryType)) {
    return <Text style={styles.detailTitle}>{describeHealth(e.entryType, e.payload)}</Text>;
  }
  return null;
}

function fmtSet(s: WorkoutSetDetail, unitPref: UnitPreference): string {
  const name = s.movement ?? s.movementRaw ?? "?";
  const bits = [name];
  if (s.reps != null) bits.push(`${s.reps} reps`);
  // Canonical kg on the wire; convert for the viewer's preference.
  if (s.weightKg != null) bits.push(formatWeight(s.weightKg, unitPref));
  if (s.distanceM != null) bits.push(`${s.distanceM} m`);
  return bits.join(" · ");
}

function describeHealth(type: string, data: Record<string, unknown>): string {
  switch (type) {
    case "recovery": {
      const s = num(data.recoveryScore);
      return s != null ? `Recovery ${s}%` : "Recovery";
    }
    case "strain": {
      const s = num(data.strain);
      return s != null ? `Strain ${s}` : "Strain";
    }
    case "sleep": {
      const s = num(data.score) ?? num(data.sleepPerformance);
      return s != null ? `Sleep score ${s}` : "Sleep";
    }
    case "stress":
      return "Stress";
    case "activity":
      return "Activity";
    default:
      return type;
  }
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function avg(values: Array<number | null>): number | null {
  const clean = values.filter((v): v is number => v != null);
  if (clean.length === 0) return null;
  return Math.round((clean.reduce((a, b) => a + b, 0) / clean.length) * 10) / 10;
}

function StatTile({
  value,
  label,
  onPress,
}: {
  value: string;
  label: string;
  onPress?: () => void;
}) {
  if (!onPress) {
    return (
      <View style={styles.tile}>
        <Text style={styles.tileValue}>{value}</Text>
        <Text style={styles.tileLabel}>{label}</Text>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`View ${label}`}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <Feather name="chevron-right" size={14} color={colors.muted} style={styles.tileChevron} />
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </Pressable>
  );
}

function TrendStat({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress?: () => void;
}) {
  if (!onPress) {
    return (
      <View style={styles.trendStat}>
        <Text style={styles.trendValue}>{value}</Text>
        <Text style={styles.trendLabel}>{label}</Text>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`View ${label}`}
      style={({ pressed }) => [styles.trendStat, pressed && styles.pressed]}
    >
      <Text style={styles.trendValue}>{value}</Text>
      <Text style={styles.trendLabel}>{label}</Text>
    </Pressable>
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
  scroll: { paddingTop: spacing.md, paddingBottom: spacing.xl },
  pressed: { opacity: 0.7 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  headerLeft: { flexShrink: 1 },
  safetyButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceGlass,
  },
  heading: { color: colors.text, fontSize: typeScale.title, fontWeight: "700" },
  segment: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  segmentPill: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
  },
  segmentPillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  segmentText: { color: colors.muted, fontSize: typeScale.small, fontWeight: "700" },
  segmentTextActive: { color: colors.onAccent },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  sectionTick: {
    width: 3,
    height: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  section: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  tiles: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  tile: {
    flexGrow: 1,
    flexBasis: "45%",
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  tileValue: { color: colors.accent, fontSize: 20, fontWeight: "800" },
  tileLabel: { color: colors.muted, fontSize: typeScale.tiny, fontWeight: "600", marginTop: 2 },
  tileChevron: { position: "absolute", top: 8, right: 8 },
  trendRow: { flexDirection: "row", justifyContent: "space-between" },
  trendStat: { alignItems: "center", flex: 1 },
  trendValue: { color: colors.accent, fontSize: 18, fontWeight: "800" },
  trendLabel: { color: colors.muted, fontSize: typeScale.tiny, marginTop: 2, textAlign: "center" },
  rowCard: { marginBottom: spacing.sm },
  rowTitle: { color: colors.text, fontSize: typeScale.body, fontWeight: "600" },
  rowValue: { color: colors.accent, fontSize: typeScale.body, fontWeight: "700", marginTop: 2 },
  showMore: { alignItems: "center", paddingVertical: spacing.sm, marginBottom: spacing.sm },
  showMoreText: { color: colors.accent, fontSize: typeScale.small, fontWeight: "700" },
  detailBlock: { marginTop: spacing.sm, gap: spacing.sm },
  detailTitle: { color: colors.text, fontSize: typeScale.body, fontWeight: "700" },
  part: {
    borderTopColor: colors.hairline,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  partName: { color: colors.accent, fontSize: typeScale.small, fontWeight: "700", marginBottom: 2 },
  setLine: { color: colors.text, fontSize: typeScale.small, lineHeight: 22 },
  threadLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingVertical: 4,
  },
  threadLinkText: { color: colors.accent, fontSize: typeScale.small, fontWeight: "700" },
  loadMore: { alignItems: "center", paddingVertical: spacing.md, marginBottom: spacing.lg },
  loadMoreText: { color: colors.accent, fontSize: typeScale.small, fontWeight: "700" },
  /* Journal section */
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  filterPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
  },
  filterPillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  filterText: { color: colors.muted, fontSize: typeScale.small, fontWeight: "700" },
  filterTextActive: { color: colors.onAccent },
  journalCard: {
    padding: 0,
    overflow: "hidden",
    borderRadius: radius.lg,
    marginBottom: spacing.sm,
  },
  journalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.md + 4,
    minHeight: 44,
  },
  journalHeaderText: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexShrink: 1 },
  journalDate: { color: colors.text, fontSize: typeScale.body, fontWeight: "600" },
  journalBody: {
    paddingHorizontal: spacing.md + 4,
    paddingBottom: spacing.md + 4,
    borderTopColor: colors.hairline,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  /* Notes journal */
  addCard: { marginBottom: spacing.md },
  addInput: {
    color: colors.text,
    fontSize: typeScale.body,
    lineHeight: 22,
    minHeight: 56,
    textAlignVertical: "top",
  },
  addBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
  },
  addError: { color: colors.danger, fontSize: typeScale.small, fontWeight: "600" },
  offlineSaved: { color: colors.ok, fontSize: typeScale.small, fontWeight: "600" },
  addBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
  },
  addBtnDisabled: { opacity: 0.5 },
  addBtnText: { color: colors.onAccent, fontSize: typeScale.small, fontWeight: "700" },
  noteCard: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  noteSwipeWrap: { marginBottom: spacing.md },
  noteHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 32,
  },
  noteDate: {
    color: colors.accent,
    fontSize: typeScale.tiny,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  noteSnippet: {
    color: colors.text,
    fontSize: typeScale.body,
    lineHeight: 22,
    marginTop: spacing.xs,
  },
  noteInput: {
    color: colors.text,
    fontSize: typeScale.body,
    lineHeight: 22,
    minHeight: 140,
    textAlignVertical: "top",
    marginTop: spacing.md,
  },
  noteFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.md,
  },
  noteStatus: { color: colors.muted, fontSize: typeScale.small },
  noteDelete: { padding: spacing.xs },
});

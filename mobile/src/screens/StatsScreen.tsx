import React, { useCallback, useRef, useState } from "react";
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { api } from "../api/client";
import type {
  BenchmarkCategory,
  BenchmarkSummary,
  Goal,
  GoalType,
  MacroGoals,
  Pr,
  Progression,
  StrengthLift,
  TimelineEntry,
  User,
} from "../api/types";
import { usePreferences } from "../preferences/PreferencesContext";
import { AppHeader } from "../components/AppHeader";
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Muted,
  Pill,
  Screen,
  TextField,
} from "../components/ui";
import { StatsSkeleton } from "../components/Skeleton";
import { KettlebellIndicator } from "../components/KettlebellRefresh";
import { NotebookEmpty } from "../components/NotebookEmpty";
import { GoalCard } from "../components/goals";
import { BenchmarkCard } from "../components/benchmarks";
import { ManageNavigation } from "../components/ManageNavigation";
import { LiftTrendChart } from "../components/LiftTrendChart";
import {
  SleepCard,
  HrvCard,
  MacrosCard,
  MoodCard,
  StressCard,
  ManageDashboard,
} from "../components/vitality";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";
import type { RootStackParamList } from "../navigation/types";
import type { VitalityCategory, VitalitySummary } from "../vitality/types";
import { summarizeSleep, summarizeHrv, summarizeMacros, summarizeMood } from "../vitality/summary";
import { buildVitalitySummaries } from "../vitality/fromTimeline";
import { haptics } from "../lib/haptics";
import { errorMessage } from "../lib/errors";
import { weightUnit, type UnitPreference } from "../lib/units";
import { useUnitPreference } from "../lib/useUnitPreference";

type WorkoutSummary = { id: string; title: string | null; completedAt: string | null };

type StatsData = {
  prs: Pr[];
  progressions: Progression[];
  workouts: WorkoutSummary[];
  timeline: TimelineEntry[];
};

const EMPTY: StatsData = { prs: [], progressions: [], workouts: [], timeline: [] };

const GOAL_TYPES: Array<{ value: GoalType; label: string }> = [
  { value: "lift", label: "Lift" },
  { value: "benchmark_wod", label: "Benchmark" },
  { value: "race_time", label: "Race" },
  { value: "body_comp", label: "Body comp" },
  { value: "custom", label: "Custom" },
];

type FilterTab = "all" | "lifts" | "wods" | "vitality";

const FILTER_TABS: Array<{ key: FilterTab; label: string }> = [
  { key: "all", label: "All" },
  { key: "lifts", label: "Lifts" },
  { key: "wods", label: "WODs" },
  { key: "vitality", label: "Vitality" },
];

function isTimeType(type: GoalType): boolean {
  return type === "benchmark_wod" || type === "race_time";
}

function defaultUnit(type: GoalType, pref: UnitPreference): string {
  return isTimeType(type) ? "mm:ss" : weightUnit(pref);
}

function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function benchmarkForPr(pr: Pr, benchmarks: BenchmarkSummary[]): BenchmarkSummary | undefined {
  const nm = normalize(pr.movement);
  return benchmarks.find((b) => normalize(b.name) === nm);
}

export function StatsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  // Weights are stored in kg; inputs and labels follow the user's preference.
  const unitPref = useUnitPreference();
  const {
    feedHidden,
    toggleFeedHidden,
    digestMode,
    toggleDigestMode,
    vitalityPinned,
    vitalityHidden,
    toggleVitalityCategory,
  } = usePreferences();
  const [data, setData] = useState<StatsData>(EMPTY);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [benchmarks, setBenchmarks] = useState<BenchmarkSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const contentOpacity = useRef(new Animated.Value(1)).current;
  const pendingFilter = useRef<FilterTab>("all");

  const switchFilter = useCallback(
    (next: FilterTab) => {
      if (next === activeFilter) return;
      // Fade out → switch → fade in
      Animated.timing(contentOpacity, {
        toValue: 0,
        duration: 120,
        useNativeDriver: true,
      }).start(() => {
        pendingFilter.current = next;
        setActiveFilter(next);
        Animated.timing(contentOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }).start();
      });
    },
    [activeFilter, contentOpacity],
  );

  // New-goal form state.
  const [showForm, setShowForm] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [formType, setFormType] = useState<GoalType>("lift");
  const [formName, setFormName] = useState("");
  const [formTarget, setFormTarget] = useState("");
  const [formUnit, setFormUnit] = useState<string>(() => weightUnit(unitPref));
  const [formDeadline, setFormDeadline] = useState("");

  // Vitality is derived from the same authenticated timeline request as the
  // rest of Stats, so empty categories stay hidden until real data exists.
  const [vitalityData, setVitalityData] = useState<VitalitySummary[]>([]);

  // e1RM progression per lift (from /stats/strength) for the Lifts filter.
  const [lifts, setLifts] = useState<StrengthLift[]>([]);
  const [liftUnit, setLiftUnit] = useState<string>(() => weightUnit(unitPref));

  // Daily macro targets (from the user profile) + editor sheet state.
  const [macroGoals, setMacroGoals] = useState<MacroGoals | null>(null);
  const [showMacroForm, setShowMacroForm] = useState(false);
  const [macroBusy, setMacroBusy] = useState(false);
  const [mCal, setMCal] = useState("");
  const [mProtein, setMProtein] = useState("");
  const [mCarbs, setMCarbs] = useState("");
  const [mFat, setMFat] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prs, progressions, workouts, timeline, goalsRes, benchmarksRes, meRes, strengthRes] =
        await Promise.all([
          api<{ prs: Pr[] }>("/prs"),
          api<{ progressions: Progression[] }>("/progressions"),
          api<{ workouts: WorkoutSummary[] }>("/workouts?limit=10"),
          api<{ entries: TimelineEntry[] }>("/timeline?limit=30"),
          api<{ goals: Goal[] }>("/goals"),
          api<{ benchmarks: BenchmarkSummary[] }>("/stats/benchmarks/summary"),
          api<{ user: User }>("/auth/me"),
          api<{ unit: string; lifts: StrengthLift[] }>("/stats/strength"),
        ]);

      setMacroGoals(meRes.user.macroGoals ?? null);
      setLifts(strengthRes.lifts);
      setLiftUnit(strengthRes.unit);

      setGoals(goalsRes.goals);
      setBenchmarks(benchmarksRes.benchmarks);
      setData({
        prs: prs.prs,
        progressions: progressions.progressions,
        workouts: workouts.workouts,
        timeline: timeline.entries,
      });
      setVitalityData(buildVitalitySummaries(timeline.entries));
    } catch (err) {
      setError(errorMessage(err, "Could not load stats"));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const selectType = (t: GoalType) => {
    setFormType(t);
    setFormUnit(defaultUnit(t, unitPref));
  };

  const saveGoal = async () => {
    if (!formName.trim() || !formTarget.trim()) return;
    setFormBusy(true);
    setError(null);
    try {
      const raw = formTarget.trim();
      let targetValue = Number.parseFloat(raw);
      if (isTimeType(formType)) {
        const mm = raw.match(/^(\d{1,3}):(\d{2})$/);
        targetValue = mm ? Number(mm[1]) * 60 + Number(mm[2]) : targetValue;
      }
      if (!Number.isFinite(targetValue) || targetValue <= 0)
        throw new Error("Enter a valid target");
      await api<{ goal: Goal }>("/goals", {
        method: "POST",
        body: {
          type: formType,
          name: formName.trim(),
          targetValue,
          targetUnit: formUnit.trim() || defaultUnit(formType, unitPref),
          deadline: formDeadline.trim() || undefined,
        },
      });
      setShowForm(false);
      setFormName("");
      setFormTarget("");
      setFormDeadline("");
      haptics.success();
      void load();
    } catch (err) {
      setError(errorMessage(err, "Could not create goal"));
    } finally {
      setFormBusy(false);
    }
  };

  const abandonGoal = async (goalId: string) => {
    setError(null);
    try {
      await api<{ goal: Goal }>(`/goals/${goalId}`, {
        method: "PATCH",
        body: { status: "abandoned" },
      });
      void load();
    } catch (err) {
      setError(errorMessage(err, "Could not update goal"));
    }
  };

  const openMacroForm = () => {
    setMCal(macroGoals?.calories != null ? String(macroGoals.calories) : "");
    setMProtein(macroGoals?.proteinG != null ? String(macroGoals.proteinG) : "");
    setMCarbs(macroGoals?.carbsG != null ? String(macroGoals.carbsG) : "");
    setMFat(macroGoals?.fatG != null ? String(macroGoals.fatG) : "");
    setShowMacroForm(true);
  };

  const saveMacroGoals = async () => {
    setMacroBusy(true);
    setError(null);
    try {
      const num = (s: string) => {
        const t = s.trim();
        if (!t) return undefined;
        const v = Number.parseFloat(t);
        if (!Number.isFinite(v) || v < 0) throw new Error("Enter valid macro numbers");
        return v;
      };
      const goals: MacroGoals = {};
      const cal = num(mCal);
      const pro = num(mProtein);
      const carb = num(mCarbs);
      const fat = num(mFat);
      if (cal != null) goals.calories = cal;
      if (pro != null) goals.proteinG = pro;
      if (carb != null) goals.carbsG = carb;
      if (fat != null) goals.fatG = fat;
      const body = Object.keys(goals).length > 0 ? goals : null;
      const res = await api<{ user: User }>("/auth/profile", {
        method: "PATCH",
        body: { macroGoals: body },
      });
      setMacroGoals(res.user.macroGoals ?? null);
      setShowMacroForm(false);
      haptics.success();
    } catch (err) {
      setError(errorMessage(err, "Could not save macro goals"));
    } finally {
      setMacroBusy(false);
    }
  };

  // Filter logic — strength lifts and conditioning WODs stay strictly separate.
  const isLift = activeFilter === "lifts";
  const isWod = activeFilter === "wods";
  const isVitality = activeFilter === "vitality";
  const WOD_CATEGORIES: BenchmarkCategory[] = ["girl_wod", "hero_wod", "hyrox", "race"];

  const visibleBenchmarks = isVitality
    ? []
    : isLift
      ? benchmarks.filter((b) => b.category === "lift")
      : isWod
        ? benchmarks.filter((b) => WOD_CATEGORIES.includes(b.category))
        : benchmarks;

  const visiblePrs = isVitality
    ? []
    : isLift
      ? data.prs.filter((p) => p.metric === "weight")
      : isWod
        ? data.prs.filter((p) => p.metric !== "weight")
        : data.prs;

  const visibleGoals = isVitality
    ? []
    : isLift
      ? goals.filter((g) => g.type === "lift")
      : isWod
        ? goals.filter((g) => g.type === "benchmark_wod" || g.type === "race_time")
        : goals;

  const showProgressions = activeFilter === "all" || isLift;
  const visibleProgressions = showProgressions ? data.progressions : [];
  const showWorkouts = activeFilter === "all" || isWod;
  const visibleWorkouts = showWorkouts ? data.workouts : [];
  const showTimeline = activeFilter === "all";
  const showVitality = activeFilter === "all" || isVitality;

  // Progressive visibility: only show categories that have data
  const visibleVitality = vitalityData.filter((v) => {
    if (vitalityHidden.includes(v.category as VitalityCategory)) return false;
    if (!vitalityPinned.includes(v.category as VitalityCategory)) return false;
    return true;
  });

  return (
    <Screen>
      <AppHeader title="Stats" />
      {/* Kept mounted through refresh so the kettlebell indicator can spin. */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={load} tintColor="transparent" />
        }
      >
        {loading ? (
          <StatsSkeleton />
        ) : (
          <>
            {error ? <ErrorBanner message={error} onRetry={load} /> : null}

            {/* Filter pills */}
            <View style={styles.filterRow}>
              {FILTER_TABS.map((tab) => (
                <Pressable
                  key={tab.key}
                  onPress={() => switchFilter(tab.key)}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.filterPill,
                    activeFilter === tab.key && styles.filterPillActive,
                    pressed && styles.pressed,
                  ]}
                  accessibilityLabel={`Filter: ${tab.label}`}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      activeFilter === tab.key && styles.filterPillTextActive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Animated.View style={{ opacity: contentOpacity }}>
              {/* ─── Training Benchmarks ─── */}
              {activeFilter !== "vitality" ? (
                <>
                  <SectionTitle>Training Benchmarks</SectionTitle>
                  {visibleBenchmarks.length === 0 ? (
                    <EmptyState
                      title="No benchmarks logged yet"
                      icon="activity"
                      hint="Log a named workout (Fran, Murph, 5K) or a lift PR and it shows here with a trend line."
                    />
                  ) : (
                    visibleBenchmarks.map((b) => (
                      <BenchmarkCard
                        key={b.id}
                        benchmark={b}
                        onPress={() =>
                          navigation.navigate("BenchmarkDetail", { benchmarkId: b.id })
                        }
                      />
                    ))
                  )}

                  {/* Goals */}
                  <View style={styles.goalsHeader}>
                    <SectionTitle>Goals</SectionTitle>
                    <Pressable
                      onPress={() => setShowForm((s) => !s)}
                      hitSlop={8}
                      style={({ pressed }) => [styles.newGoalBtn, pressed && styles.pressed]}
                      accessibilityLabel="New goal"
                    >
                      <Feather name={showForm ? "x" : "plus"} size={13} color={colors.accent} />
                      <Text style={styles.newGoalText}>{showForm ? "Close" : "New goal"}</Text>
                    </Pressable>
                  </View>

                  {/* Goal form rendered as a bottom-sheet modal */}
                  <Modal
                    visible={showForm}
                    transparent
                    animationType="slide"
                    onRequestClose={() => setShowForm(false)}
                  >
                    <Pressable style={styles.modalOverlay} onPress={() => setShowForm(false)}>
                      <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
                        <View style={styles.sheetHandle} />
                        <Text style={styles.formTitle}>New goal</Text>
                        <View style={styles.providerRow}>
                          {GOAL_TYPES.map((o) => (
                            <Pressable
                              key={o.value}
                              onPress={() => selectType(o.value)}
                              hitSlop={6}
                              style={({ pressed }) => [
                                styles.providerPill,
                                formType === o.value && styles.providerPillActive,
                                pressed && styles.pressed,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.providerPillText,
                                  formType === o.value && styles.providerPillTextActive,
                                ]}
                              >
                                {o.label}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                        <TextField
                          label="Name"
                          value={formName}
                          onChangeText={setFormName}
                          placeholder={
                            formType === "lift"
                              ? "Back Squat"
                              : isTimeType(formType)
                                ? "Fran"
                                : "Body weight"
                          }
                          autoCapitalize="words"
                        />
                        <View style={styles.formRow}>
                          <View style={styles.formTarget}>
                            <TextField
                              label={
                                isTimeType(formType) ? "Target time (mm:ss or sec)" : "Target value"
                              }
                              value={formTarget}
                              onChangeText={setFormTarget}
                              placeholder={isTimeType(formType) ? "5:00" : "140"}
                              keyboardType={
                                isTimeType(formType) ? "numbers-and-punctuation" : "decimal-pad"
                              }
                            />
                          </View>
                          <View style={styles.formUnit}>
                            <TextField
                              label="Unit"
                              value={formUnit}
                              onChangeText={setFormUnit}
                              placeholder={weightUnit(unitPref)}
                              autoCapitalize="none"
                            />
                          </View>
                        </View>
                        <TextField
                          label="Deadline (optional)"
                          value={formDeadline}
                          onChangeText={setFormDeadline}
                          placeholder="YYYY-MM-DD"
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                        <Button
                          label="Save goal"
                          onPress={saveGoal}
                          loading={formBusy}
                          icon="check"
                        />
                      </Pressable>
                    </Pressable>
                  </Modal>

                  {/* Macro goal editor (Vitality) */}
                  <Modal
                    visible={showMacroForm}
                    transparent
                    animationType="slide"
                    onRequestClose={() => setShowMacroForm(false)}
                  >
                    <Pressable style={styles.modalOverlay} onPress={() => setShowMacroForm(false)}>
                      <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
                        <View style={styles.sheetHandle} />
                        <Text style={styles.formTitle}>Daily macro goals</Text>
                        <Muted>Leave a field blank to skip it. Clear all to remove goals.</Muted>
                        <TextField
                          label="Calories"
                          value={mCal}
                          onChangeText={setMCal}
                          placeholder="2400"
                          keyboardType="number-pad"
                        />
                        <View style={styles.formRow}>
                          <View style={styles.formTarget}>
                            <TextField
                              label="Protein (g)"
                              value={mProtein}
                              onChangeText={setMProtein}
                              placeholder="160"
                              keyboardType="number-pad"
                            />
                          </View>
                          <View style={styles.formUnit}>
                            <TextField
                              label="Carbs (g)"
                              value={mCarbs}
                              onChangeText={setMCarbs}
                              placeholder="250"
                              keyboardType="number-pad"
                            />
                          </View>
                        </View>
                        <TextField
                          label="Fat (g)"
                          value={mFat}
                          onChangeText={setMFat}
                          placeholder="70"
                          keyboardType="number-pad"
                        />
                        <Button
                          label="Save goals"
                          onPress={saveMacroGoals}
                          loading={macroBusy}
                          icon="check"
                        />
                      </Pressable>
                    </Pressable>
                  </Modal>

                  {visibleGoals.length === 0 && !showForm ? (
                    <EmptyState
                      title="No goals yet"
                      icon="target"
                      hint="Set a target and Ticket tracks it from your logs."
                    />
                  ) : (
                    visibleGoals.map((g) => (
                      <GoalCard key={g.id} goal={g} onAbandon={abandonGoal} />
                    ))
                  )}

                  {/* Personal records */}
                  <SectionTitle>Personal records</SectionTitle>
                  {visiblePrs.length === 0 ? (
                    <EmptyState
                      title="No PRs yet"
                      icon="award"
                      hint="Log a workout and beat a previous best."
                    />
                  ) : (
                    visiblePrs.map((p) => {
                      const benchmark = benchmarkForPr(p, benchmarks);
                      const content = (
                        <Card>
                          <View style={styles.prRow}>
                            <View style={styles.prNameRow}>
                              <Feather name="award" size={14} color={colors.accent} />
                              <Text style={styles.prName}>{p.movement}</Text>
                            </View>
                            <View style={styles.prRight}>
                              <Text style={styles.prValue}>{formatValue(p)}</Text>
                              {benchmark ? (
                                <Feather name="chevron-right" size={14} color={colors.muted} />
                              ) : null}
                            </View>
                          </View>
                          <Muted>{shortDate(p.achievedAt)}</Muted>
                        </Card>
                      );
                      return benchmark ? (
                        <Pressable
                          key={p.id}
                          onPress={() =>
                            navigation.navigate("BenchmarkDetail", { benchmarkId: benchmark.id })
                          }
                          hitSlop={4}
                          style={({ pressed }) => pressed && styles.pressed}
                        >
                          {content}
                        </Pressable>
                      ) : (
                        <React.Fragment key={p.id}>{content}</React.Fragment>
                      );
                    })
                  )}

                  {/* e1RM progression charts (lifts with 2+ logged sessions) */}
                  {showProgressions && lifts.length > 0 ? (
                    <>
                      <SectionTitle>e1RM progression</SectionTitle>
                      {lifts.map((lift) => (
                        <Card key={lift.movementId}>
                          <Text style={styles.prName}>{lift.movement}</Text>
                          <Muted>
                            best {Math.round(lift.best)} {liftUnit} · {lift.count} sessions
                          </Muted>
                          <LiftTrendChart lift={lift} unit={liftUnit} />
                        </Card>
                      ))}
                    </>
                  ) : null}

                  {/* Progression upgrades (strength variation upgrades) */}
                  {showProgressions ? (
                    <>
                      <SectionTitle>Progression upgrades</SectionTitle>
                      {visibleProgressions.length === 0 ? (
                        <EmptyState
                          title="None yet"
                          hint="Moving to a harder variation (e.g. step-ups → box jumps) shows up here."
                        />
                      ) : (
                        visibleProgressions.map((p) => (
                          <Card key={p.id}>
                            {p.kind === "equipment_change" ? (
                              <>
                                <Text style={styles.progText}>{p.toMovement ?? p.family}</Text>
                                <Text style={styles.progText}>
                                  {p.detail ?? "heavier equipment"}
                                </Text>
                              </>
                            ) : (
                              <Text style={styles.progText}>
                                {p.fromMovement ?? "Baseline"} →{" "}
                                {p.toMovement ?? "harder variation"}
                              </Text>
                            )}
                            <Muted>{shortDate(p.achievedAt)}</Muted>
                          </Card>
                        ))
                      )}
                    </>
                  ) : null}

                  {/* Recent workouts (conditioning WODs) */}
                  {showWorkouts ? (
                    <>
                      <SectionTitle>Recent workouts</SectionTitle>
                      {visibleWorkouts.length === 0 ? (
                        <NotebookEmpty
                          title="No workouts yet"
                          hint="A blank page — your logged WODs will appear here."
                          doodle="activity"
                        />
                      ) : (
                        visibleWorkouts.map((w) => (
                          <Card key={w.id}>
                            <Text style={styles.prName}>{w.title ?? "Workout"}</Text>
                            {w.completedAt ? <Muted>{shortDate(w.completedAt)}</Muted> : null}
                          </Card>
                        ))
                      )}
                    </>
                  ) : null}
                </>
              ) : null}

              {/* ─── Daily Vitality ─── */}
              {showVitality ? (
                <>
                  <SectionTitle>Daily Vitality</SectionTitle>

                  {visibleVitality.length === 0 ? (
                    <EmptyState
                      title="No vitality data yet"
                      icon="heart"
                      hint="Connect a wearable or log your sleep, recovery, and mood to see insights here."
                    />
                  ) : (
                    visibleVitality.map((v) => {
                      switch (v.category) {
                        case "sleep":
                          return <SleepCard key="sleep" data={v} />;
                        case "hrv":
                          return <HrvCard key="hrv" data={v} />;
                        case "macros":
                          return (
                            <MacrosCard
                              key="macros"
                              data={v}
                              goals={macroGoals}
                              onEditGoals={openMacroForm}
                            />
                          );
                        case "mood":
                          return <MoodCard key="mood" data={v} />;
                        case "stress":
                          return <StressCard key="stress" data={v} />;
                        default:
                          return null;
                      }
                    })
                  )}

                  <ManageDashboard
                    pinned={vitalityPinned}
                    hidden={vitalityHidden}
                    onToggle={toggleVitalityCategory}
                  />
                </>
              ) : null}

              {/* Timeline (only on the All view) */}
              {showTimeline ? (
                <>
                  <SectionTitle>Timeline</SectionTitle>
                  {data.timeline.length === 0 ? (
                    <EmptyState title="Nothing on the timeline yet" />
                  ) : (
                    data.timeline.map((e) => (
                      <Card key={e.id}>
                        <View style={styles.prRow}>
                          <Text style={styles.prName}>
                            {e.entryDate} · {e.entryType}
                          </Text>
                          <Pill
                            label={e.source.replace(/_/g, " ")}
                            tone={e.source.startsWith("ai_") ? "accent" : "default"}
                          />
                        </View>
                      </Card>
                    ))
                  )}
                </>
              ) : null}

              {/* Manage Navigation drawer (always available, any filter) */}
              <ManageNavigation
                feedHidden={feedHidden}
                onToggleFeed={toggleFeedHidden}
                digestMode={digestMode}
                onToggleDigest={toggleDigestMode}
              />
            </Animated.View>
          </>
        )}
      </ScrollView>
      <KettlebellIndicator active={loading} top={8} />
    </Screen>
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

function formatValue(p: Pr): string {
  if (p.metric === "weight") return `${p.value} ${p.unit ?? "kg"}`;
  if (p.metric === "distance") return `${p.value} ${p.unit ?? "m"}`;
  if (p.metric === "time")
    return `${Math.floor(p.value / 60)}:${String(Math.round(p.value % 60)).padStart(2, "0")}`;
  return `${p.value} ${p.metric}`;
}

function shortDate(iso: string): string {
  return iso.slice(0, 10);
}

const styles = StyleSheet.create({
  /* Filter pills */
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.md,
    marginTop: spacing.xs,
  },
  filterPill: {
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
  },
  filterPillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  filterPillText: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontWeight: "600",
  },
  filterPillTextActive: {
    color: colors.onAccent,
  },
  /* Section titles */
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
    fontFamily: fonts.sans,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  /* PRs */
  prRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  prNameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexShrink: 1 },
  prName: { color: colors.text, fontSize: typeScale.body, fontWeight: "600" },
  prRight: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  prValue: { color: colors.accent, fontSize: typeScale.body, fontWeight: "700" },
  progText: { color: colors.text, fontSize: typeScale.body },
  /* Goals */
  goalsHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  newGoalBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.lg,
  },
  newGoalText: { color: colors.accent, fontSize: typeScale.small, fontWeight: "700" },
  formTitle: {
    color: colors.text,
    fontSize: typeScale.body,
    fontFamily: fonts.sans,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  providerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  providerPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
  },
  providerPillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  providerPillText: { color: colors.muted, fontSize: typeScale.small, fontWeight: "600" },
  providerPillTextActive: { color: colors.onAccent },
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    maxHeight: "85%",
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: "center",
    marginBottom: spacing.md,
  },
  formRow: { flexDirection: "row", gap: spacing.sm },
  formTarget: { flex: 2 },
  formUnit: { flex: 1 },
  pressed: { opacity: 0.7 },
});

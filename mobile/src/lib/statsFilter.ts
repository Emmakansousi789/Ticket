import type {
  BenchmarkCategory,
  BenchmarkSummary,
  Goal,
  GoalType,
  Pr,
  Progression,
} from "../api/types";
import type { VitalityCategory, VitalitySummary } from "../vitality/types";

/** The trimmed workout row the stats timeline shows. */
export type WorkoutSummary = { id: string; title: string | null; completedAt: string | null };

/**
 * Which slice of the stats screen is showing. Strength lifts and conditioning
 * WODs are deliberately kept apart — a deadlift PR and a Fran time are
 * different achievements, and mixing them makes both look worse.
 */
export type FilterTab = "all" | "lifts" | "wods" | "vitality";

const WOD_CATEGORIES: BenchmarkCategory[] = ["girl_wod", "hero_wod", "hyrox", "race"];
const WOD_GOAL_TYPES: GoalType[] = ["benchmark_wod", "race_time"];

type Inputs = {
  tab: FilterTab;
  benchmarks: BenchmarkSummary[];
  prs: Pr[];
  goals: Goal[];
  progressions: Progression[];
  workouts: WorkoutSummary[];
  vitality: VitalitySummary[];
  /** Vitality cards the user has turned on. */
  pinnedVitality: VitalityCategory[];
  /** Vitality cards the user has switched off. */
  hiddenVitality: VitalityCategory[];
};

export type StatsView = {
  benchmarks: BenchmarkSummary[];
  prs: Pr[];
  goals: Goal[];
  progressions: Progression[];
  workouts: WorkoutSummary[];
  vitality: VitalitySummary[];
  showProgressions: boolean;
  showWorkouts: boolean;
  showTimeline: boolean;
  showVitality: boolean;
};

/**
 * Resolve one tab into the exact lists the screen renders. Kept out of the
 * component so the tab rules are stated once and can be tested directly —
 * they are the part of this screen most likely to be wrong and least likely
 * to be noticed.
 */
export function selectStatsView({
  tab,
  benchmarks,
  prs,
  goals,
  progressions,
  workouts,
  vitality,
  pinnedVitality,
  hiddenVitality,
}: Inputs): StatsView {
  const showProgressions = tab === "all" || tab === "lifts";
  const showWorkouts = tab === "all" || tab === "wods";

  return {
    benchmarks: selectBenchmarks(tab, benchmarks),
    prs: selectPrs(tab, prs),
    goals: selectGoals(tab, goals),
    progressions: showProgressions ? progressions : [],
    workouts: showWorkouts ? workouts : [],
    vitality:
      tab === "all" || tab === "vitality"
        ? selectVitality(vitality, pinnedVitality, hiddenVitality)
        : [],
    showProgressions,
    showWorkouts,
    showTimeline: tab === "all",
    showVitality: tab === "all" || tab === "vitality",
  };
}

function selectBenchmarks(tab: FilterTab, all: BenchmarkSummary[]): BenchmarkSummary[] {
  if (tab === "vitality") return [];
  if (tab === "lifts") return all.filter((b) => b.category === "lift");
  if (tab === "wods") return all.filter((b) => WOD_CATEGORIES.includes(b.category));
  return all;
}

function selectPrs(tab: FilterTab, all: Pr[]): Pr[] {
  if (tab === "vitality") return [];
  if (tab === "lifts") return all.filter((p) => p.metric === "weight");
  if (tab === "wods") return all.filter((p) => p.metric !== "weight");
  return all;
}

function selectGoals(tab: FilterTab, all: Goal[]): Goal[] {
  if (tab === "vitality") return [];
  if (tab === "lifts") return all.filter((g) => g.type === "lift");
  if (tab === "wods") return all.filter((g) => WOD_GOAL_TYPES.includes(g.type));
  return all;
}

/** A card renders only if the user pinned it on and has not switched it off. */
function selectVitality(
  all: VitalitySummary[],
  pinned: VitalityCategory[],
  hidden: VitalityCategory[],
): VitalitySummary[] {
  return all.filter((v) => {
    const category = v.category as VitalityCategory;
    return pinned.includes(category) && !hidden.includes(category);
  });
}

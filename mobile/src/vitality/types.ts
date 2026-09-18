/** Individual daily vitality metric records. */

export type VitalityCategory = "sleep" | "hrv" | "macros" | "mood" | "stress";

export type SleepEntry = {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  hours: number;
  deepMinutes: number | null;
  remMinutes: number | null;
  score: number | null; // 0–100
  source: "whoop" | "garmin" | "apple_health" | "google_health_connect" | "manual";
  createdAt: string;
};

export type HrvEntry = {
  id: string;
  userId: string;
  date: string;
  /** Nightly avg HRV in ms. Null when the source only reports a readiness score (e.g. Whoop). */
  hrvMs: number | null;
  readiness: number | null; // 0–100
  restingHr: number | null;
  source: "whoop" | "garmin" | "apple_health" | "google_health_connect" | "manual";
  createdAt: string;
};

export type MacroSnapshot = {
  id: string;
  userId: string;
  date: string;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  source: "ai_chat" | "ai_image" | "manual" | "myfitnesspal";
  createdAt: string;
};

export type MoodEntry = {
  id: string;
  userId: string;
  date: string;
  score: number; // 1–10
  label: string | null; // e.g. "Fired up", "Flat"
  notes: string | null;
  source: "ai_chat" | "manual";
  createdAt: string;
};

export type StressEntry = {
  id: string;
  userId: string;
  date: string;
  /** Garmin overall stress score for the day, 0–100 (higher = more stressed). */
  score: number;
  /** Quiet/easy vs stressful day classification from the score. */
  label: string | null; // e.g. "Easy day", "Stressful day"
  source: "whoop" | "garmin" | "apple_health" | "google_health_connect" | "manual";
  createdAt: string;
};

export type VitalityEntry = SleepEntry | HrvEntry | MacroSnapshot | MoodEntry | StressEntry;

/** Aggregated view for a category — what the Stats card displays. */
export type VitalitySummary =
  | {
      category: "sleep";
      avgHours: number;
      avgScore: number | null;
      latest: SleepEntry | null;
      trend: Array<{ date: string; value: number }>; // hours per day
      summary: string | null;
    }
  | {
      category: "hrv";
      latestHrv: number | null;
      latestReadiness: number | null;
      latest: HrvEntry | null;
      trend: Array<{ date: string; value: number }>; // hrvMs per day
      summary: string | null;
    }
  | {
      category: "macros";
      avgCalories: number | null;
      avgProtein: number | null;
      avgCarbs: number | null;
      avgFat: number | null;
      latest: MacroSnapshot | null;
      trend: Array<{ date: string; value: number }>; // calories per day
      summary: string | null;
    }
  | {
      category: "mood";
      avgScore: number;
      latest: MoodEntry | null;
      trend: Array<{ date: string; value: number }>; // score per day
      summary: string | null;
    }
  | {
      category: "stress";
      avgScore: number;
      latest: StressEntry | null;
      trend: Array<{ date: string; value: number }>; // score per day
      summary: string | null;
    };

/** User preference for which vitality categories are pinned/visible. */
export type VitalityDashboardPrefs = {
  pinnedCategories: VitalityCategory[];
  hiddenCategories: VitalityCategory[];
};

/** Raw wearable payload shape for ingestion. */
export type WearableSleepPayload = {
  date: string;
  hours: number;
  deepMinutes?: number;
  remMinutes?: number;
  score?: number;
  source: SleepEntry["source"];
};

export type WearableHrvPayload = {
  date: string;
  hrvMs: number;
  readiness?: number;
  restingHr?: number;
  source: HrvEntry["source"];
};

export type VitalityInput =
  { type: "sleep"; data: WearableSleepPayload } | { type: "hrv"; data: WearableHrvPayload };

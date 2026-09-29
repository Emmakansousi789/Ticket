export type Role = "personal" | "coach";

export type UnitPreference = "metric" | "imperial";

export type AiProvider = "gemini" | "openai" | "anthropic";

export type AiKeyInfo = {
  provider: AiProvider | null;
  maskedKey: string | null;
  hasKey: boolean;
};

export type User = {
  id: string;
  email: string;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  role: Role;
  timezone: string;
  unitPreference: UnitPreference;
  emailVerified: boolean;
  newsletterOptIn: boolean;
  heightCm: number | null;
  weightKg: number | null;
  coachingDetails: string | null;
  healthConsentAgreedAt: string | null;
  avatarUrl: string | null;
  macroGoals: MacroGoals | null;
  createdAt: string;
};

export type MacroGoals = {
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
};

export type NotificationFrequency = "off" | "weekly" | "daily";

export type NotificationPrefs = {
  inactivityNudges: boolean;
  weeklySummary: boolean;
  frequency: NotificationFrequency;
};

export type AuthResponse = {
  user: User;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

export type SignupResponse = {
  status: "pending_verification";
  email: string;
  // No longer sent. Supabase Auth owns the verification email and its timing,
  // so the server has no expiry or resend-cooldown value to report. Optional
  // rather than removed so an older server still type-checks against this.
  expiresIn?: number;
  resendAfter?: number;
  coachLink: {
    status: "connected" | "already_connected";
    coachId: string;
    coachName: string;
  } | null;
  coachCodeError: string | null;
};

export type SignupInput = {
  email: string;
  password: string;
  // The API schema requires the confirmation field (services/signup.ts), and
  // the server re-checks the match even though the form already validates it,
  // so it must be sent or every signup fails with "Invalid request body".
  confirmPassword: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: Role;
  timezone: string;
  newsletterOptIn: boolean;
  termsAccepted: boolean;
  coachCode?: string;
};

export type OnboardingGoalInput = {
  type: GoalType;
  name: string;
  targetValue: number;
  targetUnit: string;
  currentValue?: number;
  deadline?: string;
};

export type OnboardingInput = {
  unitPreference?: UnitPreference;
  heightCm?: number;
  weightKg?: number;
  coachingDetails?: string;
  goals?: OnboardingGoalInput[];
  coachCode?: string;
};

export type OnboardingResponse = {
  user: User;
  goals: Goal[];
  coachLink: {
    status: "connected" | "already_connected";
    coachId: string;
    coachName: string;
  } | null;
  coachCodeError: string | null;
};

export type TimelineEntryType =
  "workout" | "macros" | "sleep" | "recovery" | "strain" | "stress" | "activity" | "note" | "mood";

export type EntrySource =
  | "ai_chat"
  | "ai_voice"
  | "ai_image"
  | "manual"
  | "whoop"
  | "garmin"
  | "apple_health"
  | "google_health_connect";

export type TimelineEntry = {
  id: string;
  entryDate: string;
  entryType: TimelineEntryType;
  source: EntrySource;
  confidence: number | null;
  payload: Record<string, unknown>;
};

// ---- Structured entries (the AI parse / manual-entry contract) ----

export type WorkoutSet = {
  movement: string;
  movementId: string | null;
  reps: number | null;
  weightKg: number | null;
  distanceM: number | null;
  durationSeconds: number | null;
  rounds: number | null;
  notes: string | null;
};

export type WorkoutPart = {
  name: string | null;
  type: "for_time" | "amrap" | "emom" | "rounds" | "strength" | "skill" | "other";
  rounds: number | null;
  timeCapSeconds: number | null;
  durationSeconds: number | null;
  result: string | null;
  notes: string | null;
  sets: WorkoutSet[];
};

export type ParsedWorkout = {
  entryType: "workout";
  entryDate: string;
  title: string | null;
  notes: string | null;
  parts: WorkoutPart[];
};

export type ParsedMacros = {
  entryType: "macros";
  entryDate: string;
  mealName: string | null;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  notes: string | null;
};

export type ParsedNote = {
  entryType: "note";
  entryDate: string;
  text: string;
};

export type ParsedEntry = ParsedWorkout | ParsedMacros | ParsedNote;

export type Pr = {
  id: string;
  movement: string;
  metric: "weight" | "reps" | "time" | "distance" | "rounds";
  value: number;
  unit: "kg" | "lb" | "m" | "mi" | null;
  achievedAt: string;
};

// ---- Named benchmark tracking (Stats tab) ----

export type BenchmarkScoring = "time" | "weight" | "reps" | "rounds";
export type BenchmarkCategory = "girl_wod" | "hero_wod" | "lift" | "hyrox" | "race" | "custom";

export type Benchmark = {
  id: string;
  name: string;
  category: BenchmarkCategory;
  scoringType: BenchmarkScoring;
};

export type BenchmarkSummary = {
  id: string;
  name: string;
  category: BenchmarkCategory;
  scoringType: BenchmarkScoring;
  unit: "kg" | "lb" | null;
  best: number | null;
  recent: number | null;
  count: number;
  trend: Array<{ date: string; value: number }>;
};

export type BenchmarkAttempt = {
  date: string;
  value: number;
  delta: number | null;
  isBest: boolean;
};

export type BenchmarkHistory = {
  benchmark: Benchmark;
  unit: "kg" | "lb" | null;
  best: number | null;
  recent: number | null;
  count: number;
  history: BenchmarkAttempt[];
};

export type Progression = {
  id: string;
  family: string;
  fromMovement: string | null;
  toMovement: string | null;
  /** "movement_upgrade" (harder variation) or "equipment_change" (same movement, heavier setup). */
  kind: "movement_upgrade" | "equipment_change";
  /** Equipment events only: the human-readable change, e.g. '20in → 24in'. */
  detail: string | null;
  achievedAt: string;
};

export type GoalType = "lift" | "benchmark_wod" | "race_time" | "body_comp" | "custom";
export type GoalStatus = "active" | "achieved" | "abandoned";

export type Goal = {
  id: string;
  type: GoalType;
  name: string;
  targetValue: number;
  targetUnit: string;
  currentValue: number | null;
  deadline: string | null;
  status: GoalStatus;
  createdAt: string;
  updatedAt: string;
};

// Deterministic structured categorization of raw log text (see
// api/src/services/structuredParse.ts).
export type FoodItem = {
  name: string;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
};

export type SetItem = {
  movement: string;
  weight: number | null;
  weightUnit: "kg" | "lb" | null;
  reps: number | null;
};

export type SupplementItem = { name: string; dose: string | null };

export type BodyMetricItem = { metric: string; value: number; unit: string };

export type StructuredCategories = {
  foods: FoodItem[];
  sets: SetItem[];
  supplements: SupplementItem[];
  bodyMetrics: BodyMetricItem[];
};

export type LogResult =
  | {
      status: "saved";
      entry: ParsedEntry;
      prs: Pr[];
      progressions: Progression[];
      goalHits: Goal[];
      categories?: StructuredCategories;
      transcript?: string;
      /** Server-side save details — `entry.id` powers the undo toast. */
      saved?: { entry?: { id?: string } };
    }
  | {
      status: "needs_confirmation";
      entry: ParsedEntry;
      confidence: number;
      reasons: string[];
      categories?: StructuredCategories;
      transcript?: string;
    };

export type QueryResult = {
  answer: string;
  sources: string[];
  sourcesSummary: {
    prs: number;
    workouts: number;
    macros: number;
    health: number;
    total: number;
  };
  aiGenerated: boolean;
};

export type WearableProvider = "whoop" | "garmin" | "apple_health" | "google_health_connect";

export type WearableConnection = {
  id: string;
  provider: WearableProvider;
  status: string;
  externalUserId: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
};

export type ClientSummary = {
  id: string;
  displayName: string;
  email: string;
  connectedAt: string | null;
  status: string;
};

export type CoachClient = {
  id: string;
  displayName: string;
  email: string;
  lastLoggedAt: string | null;
  daysSinceLastLog: number | null;
  inactive: boolean;
  prCount30: number;
  activeGoals: number;
  coachNotes: string | null;
  clientStatus: string;
};

export type CoachNote = {
  id: string;
  body: string;
  createdAt: string;
  updatedAt: string;
};

export type CoachCode = {
  code: string;
  permanent: boolean;
  expiresAt: string | null;
};

export type LinkedCoach = {
  coach: { id: string; displayName: string; email: string } | null;
  connectedAt: string | null;
};

// ---- Coach client data view ----

export type WorkoutSetDetail = {
  id: string;
  order: number;
  movementId: string | null;
  movementRaw: string | null;
  movement: string | null;
  reps: number | null;
  weightKg: number | null;
  e1rmKg: number | null;
  distanceM: number | null;
  durationSeconds: number | null;
  rounds: number | null;
  notes: string | null;
};

export type WorkoutPartDetail = {
  id: string;
  order: number;
  name: string | null;
  type: string;
  sets: WorkoutSetDetail[];
};

export type TimelineDetail = {
  workout?: {
    id: string;
    title: string | null;
    completedAt: string | null;
    threadId?: string | null;
  } | null;
  parts?: WorkoutPartDetail[];
  macros?: {
    mealName: string | null;
    calories: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
  } | null;
} | null;

export type WorkoutThreadMember = {
  id: string;
  timelineEntryId: string;
  title: string | null;
  completedAt: string | null;
  notes: string | null;
  movements: string[];
};

export type WorkoutThreadHistory = {
  thread: { id: string; name: string; createdAt: string };
  members: WorkoutThreadMember[];
};

export type ClientTimelineEntry = TimelineEntry & { detail: TimelineDetail };

export type Compliance = {
  planned: number;
  completed: number;
  percent: number | null;
  status: "on_track" | "at_risk" | "behind" | "no_plan";
};

export type ClientOverview = {
  recentLogs: ClientTimelineEntry[];
  prs: Pr[];
  goals: Goal[];
  compliance: Compliance;
  macroTrend: Array<{
    date: string;
    calories: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
  }>;
  recoveryTrend: Array<{
    date: string;
    type: string;
    source: string;
    data: Record<string, unknown>;
  }>;
};

export type ClientLogsPage = {
  entries: ClientTimelineEntry[];
  total: number;
  offset: number;
  hasMore: boolean;
};

export type StrengthLift = {
  movementId: string;
  movement: string;
  best: number;
  recent: number;
  count: number;
  trend: Array<{ date: string; value: number }>;
};

export type ClientSummaryData = {
  workoutCount30: number;
  macroCount30: number;
  compliance: Compliance;
  recentPrs: Pr[];
  healthLast7Days: Array<{
    date: string;
    type: string;
    source: string;
    data: Record<string, unknown>;
  }>;
};

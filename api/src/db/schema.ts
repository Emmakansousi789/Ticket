import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const userRole = pgEnum("user_role", ["personal", "coach"]);

export const userUnitPreference = pgEnum("user_unit_preference", ["metric", "imperial"]);

/** BYO-AI-key providers (see user_ai_settings). */
export const AI_PROVIDERS = ["gemini", "openai", "anthropic"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];
export const aiProviderEnum = pgEnum("ai_provider", AI_PROVIDERS);

export const timelineEntryType = pgEnum("timeline_entry_type", [
  "workout",
  "macros",
  "sleep",
  "recovery",
  "strain",
  "stress",
  "activity",
  "note",
  "mood",
]);

export const timelineSource = pgEnum("timeline_source", [
  "ai_chat",
  "ai_voice",
  "ai_image",
  "manual",
  "whoop",
  "garmin",
  "apple_health",
  "google_health_connect",
]);

export const workoutPartType = pgEnum("workout_part_type", [
  "for_time",
  "amrap",
  "emom",
  "rounds",
  "strength",
  "skill",
  "other",
]);

export const setMetric = pgEnum("set_metric", ["weight", "reps", "time", "distance", "rounds"]);

export const prEventType = pgEnum("pr_event_type", ["pr", "progression"]);

export const goalType = pgEnum("goal_type", [
  "lift",
  "benchmark_wod",
  "race_time",
  "body_comp",
  "custom",
]);

export const goalStatus = pgEnum("goal_status", ["active", "achieved", "abandoned"]);

export const benchmarkCategory = pgEnum("benchmark_category", [
  "girl_wod",
  "hero_wod",
  "lift",
  "hyrox",
  "race",
  "custom",
]);

export const benchmarkScoring = pgEnum("benchmark_scoring", ["time", "weight", "reps", "rounds"]);

export const wearableProvider = pgEnum("wearable_provider", [
  "whoop",
  "garmin",
  "apple_health",
  "google_health_connect",
]);

export const linkStatus = pgEnum("link_status", ["pending", "active", "revoked"]);

// ---------------------------------------------------------------------------
// Users & sessions
// ---------------------------------------------------------------------------

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: varchar("email", { length: 320 }).notNull(),
    // Supabase Auth owns credentials, so the hash is legacy: retained only so a
    // rollback to the previous auth system still finds its data.
    passwordHash: text("password_hash"),
    // The auth.users uuid for this person. NULL until the account is migrated.
    // Unique where present — many rows are still unmigrated, and a plain UNIQUE
    // constraint would allow only one row per NULL.
    authUserId: uuid("auth_user_id"),
    displayName: varchar("display_name", { length: 120 }).notNull(),
    role: userRole("role").notNull().default("personal"),
    timezone: varchar("timezone", { length: 64 }).notNull().default("UTC"),
    unitPreference: userUnitPreference("unit_preference").notNull().default("imperial"),
    emailVerified: boolean("email_verified").notNull().default(false),
    // Onboarding identity/profile fields (see migration 0008).
    firstName: varchar("first_name", { length: 80 }),
    lastName: varchar("last_name", { length: 80 }),
    phone: varchar("phone", { length: 40 }),
    newsletterOptIn: boolean("newsletter_opt_in").notNull().default(false),
    termsAgreedAt: timestamp("terms_agreed_at", { withTimezone: true }),
    heightCm: real("height_cm"),
    weightKg: real("weight_kg"),
    coachingDetails: text("coaching_details"),
    healthConsentAgreedAt: timestamp("health_consent_agreed_at", {
      withTimezone: true,
    }),
    // Optional profile photo URL (athletes + coaches).
    avatarUrl: text("avatar_url"),
    // Optional daily macro targets: {calories?, proteinG?, carbsG?, fatG?}.
    macroGoals: jsonb("macro_goals"),
    // Proactive notification preferences: {inactivityNudges, weeklySummary,
    // frequency}. Null = defaults (see services/notificationPrefs.ts).
    notificationPrefs: jsonb("notification_prefs"),
    // Expo push tokens, one per device: string[] of ExponentPushToken[...].
    pushTokens: jsonb("push_tokens").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    emailIdx: uniqueIndex("users_email_idx").on(t.email),
  }),
);

export const moderationReports = pgTable(
  "moderation_reports",
  {
    id: text("id").primaryKey(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetUserId: text("target_user_id").references(() => users.id, { onDelete: "set null" }),
    contentType: varchar("content_type", { length: 40 }).notNull(),
    contentId: text("content_id"),
    reason: varchar("reason", { length: 80 }).notNull(),
    details: text("details"),
    status: varchar("status", { length: 20 }).notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    statusIdx: index("moderation_reports_status_idx").on(t.status, t.createdAt),
    reporterIdx: index("moderation_reports_reporter_idx").on(t.reporterId, t.createdAt),
  }),
);

export const userBlocks = pgTable(
  "user_blocks",
  {
    id: text("id").primaryKey(),
    blockerId: text("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pairIdx: uniqueIndex("user_blocks_pair_idx").on(t.blockerId, t.blockedId),
    blockedIdx: index("user_blocks_blocked_idx").on(t.blockedId, t.createdAt),
  }),
);

export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    familyId: text("family_id").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    rotatedFromId: text("rotated_from_id"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    hashIdx: uniqueIndex("refresh_tokens_hash_idx").on(t.tokenHash),
    userIdx: index("refresh_tokens_user_idx").on(t.userId),
  }),
);

// ---------------------------------------------------------------------------
// Timeline (the spine of the data model)
// ---------------------------------------------------------------------------

export const timelineEntries = pgTable(
  "timeline_entries",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    entryDate: date("entry_date", { mode: "date" }).notNull(),
    entryType: timelineEntryType("entry_type").notNull(),
    source: timelineSource("source").notNull(),
    // Encrypted at rest for wearable health payloads (see lib/secretBox.ts).
    payload: jsonb("payload").notNull().default({}),
    confidence: real("confidence"),
    providerExternalId: text("provider_external_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userDateIdx: index("timeline_user_date_idx").on(t.userId, t.entryDate),
    userTypeIdx: index("timeline_user_type_idx").on(t.userId, t.entryType),
    providerDedupeIdx: uniqueIndex("timeline_provider_dedupe_idx").on(
      t.userId,
      t.source,
      t.providerExternalId,
    ),
  }),
);

// ---------------------------------------------------------------------------
// Workouts: multi-part WODs
// ---------------------------------------------------------------------------

export const workoutThreads = pgTable(
  "workout_threads",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 200 }).notNull(),
    // The movement/rep structure used for fuzzy matching (no weights/times).
    signature: jsonb("signature").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index("workout_threads_user_idx").on(t.userId, t.createdAt),
  }),
);

export const workouts = pgTable(
  "workouts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    timelineEntryId: text("timeline_entry_id")
      .notNull()
      .references(() => timelineEntries.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    notes: text("notes"),
    // Optional named-benchmark tagging (Fran, Murph, 1RM Back Squat, 5K, …).
    benchmarkId: text("benchmark_id").references(() => benchmarks.id, {
      onDelete: "set null",
    }),
    benchmarkValue: real("benchmark_value"),
    // Thread linking same-core workouts over time (see workoutThreads service).
    threadId: text("thread_id").references(() => workoutThreads.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index("workouts_user_idx").on(t.userId, t.completedAt),
    userBenchmarkIdx: index("workouts_user_benchmark_idx").on(t.userId, t.benchmarkId),
    threadIdx: index("workouts_thread_idx").on(t.threadId, t.completedAt),
  }),
);

export const workoutParts = pgTable(
  "workout_parts",
  {
    id: text("id").primaryKey(),
    workoutId: text("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    order: integer("order").notNull(),
    name: varchar("name", { length: 200 }),
    type: workoutPartType("type").notNull().default("other"),
    rounds: integer("rounds"),
    timeCapSeconds: integer("time_cap_seconds"),
    durationSeconds: integer("duration_seconds"),
    result: varchar("result", { length: 200 }),
    notes: text("notes"),
  },
  (t) => ({
    workoutIdx: index("workout_parts_workout_idx").on(t.workoutId, t.order),
  }),
);

// ---------------------------------------------------------------------------
// Movement progression model
// ---------------------------------------------------------------------------

export const movements = pgTable(
  "movements",
  {
    id: text("id").primaryKey(),
    canonicalName: varchar("canonical_name", { length: 200 }).notNull(),
    aliases: jsonb("aliases").notNull().default([]),
    category: varchar("category", { length: 80 }),
    unit: setMetric("unit").notNull().default("weight"),
    progressionFamily: varchar("progression_family", { length: 120 }),
    progressionRank: integer("progression_rank").notNull().default(1),
  },
  (t) => ({
    canonicalIdx: uniqueIndex("movements_canonical_idx").on(t.canonicalName),
    familyIdx: index("movements_family_idx").on(t.progressionFamily, t.progressionRank),
  }),
);

export const workoutSets = pgTable(
  "workout_sets",
  {
    id: text("id").primaryKey(),
    workoutPartId: text("workout_part_id")
      .notNull()
      .references(() => workoutParts.id, { onDelete: "cascade" }),
    order: integer("order").notNull(),
    movementId: text("movement_id").references(() => movements.id, {
      onDelete: "set null",
    }),
    // Kept verbatim when the movement is not yet canonicalized.
    movementRaw: varchar("movement_raw", { length: 200 }),
    reps: integer("reps"),
    weightKg: real("weight_kg"),
    // Estimated one-rep max (Epley), computed at log time for strength sets.
    e1rmKg: real("e1rm_kg"),
    distanceM: real("distance_m"),
    durationSeconds: integer("duration_seconds"),
    rounds: integer("rounds"),
    notes: text("notes"),
  },
  (t) => ({
    partIdx: index("workout_sets_part_idx").on(t.workoutPartId, t.order),
  }),
);

// ---------------------------------------------------------------------------
// Goals (lift numbers, benchmark WODs, race times, body comp, custom targets)
// ---------------------------------------------------------------------------

export const goals = pgTable(
  "goals",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: goalType("type").notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    targetValue: real("target_value").notNull(),
    targetUnit: varchar("target_unit", { length: 40 }).notNull(),
    // Latest known value, auto-synced from matching logs when possible.
    currentValue: real("current_value"),
    deadline: date("deadline", { mode: "date" }),
    status: goalStatus("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userStatusIdx: index("goals_user_status_idx").on(t.userId, t.status),
  }),
);

// ---------------------------------------------------------------------------
// Benchmarks (reference data — named CrossFit/HYROX workouts, lifts, races)
// ---------------------------------------------------------------------------

export const benchmarks = pgTable(
  "benchmarks",
  {
    id: text("id").primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    aliases: jsonb("aliases").notNull().default([]),
    category: benchmarkCategory("category").notNull(),
    scoringType: benchmarkScoring("scoring_type").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    nameIdx: uniqueIndex("benchmarks_name_idx").on(t.name),
  }),
);

// ---------------------------------------------------------------------------
// Macros
// ---------------------------------------------------------------------------

export const macros = pgTable(
  "macros",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    timelineEntryId: text("timeline_entry_id")
      .notNull()
      .references(() => timelineEntries.id, { onDelete: "cascade" }),
    entryDate: date("entry_date", { mode: "date" }).notNull(),
    mealName: varchar("meal_name", { length: 120 }),
    calories: integer("calories"),
    proteinG: real("protein_g"),
    carbsG: real("carbs_g"),
    fatG: real("fat_g"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userDateIdx: index("macros_user_date_idx").on(t.userId, t.entryDate),
  }),
);

// ---------------------------------------------------------------------------
// PRs & progression events
// ---------------------------------------------------------------------------

export const prRecords = pgTable(
  "pr_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    movementId: text("movement_id")
      .notNull()
      .references(() => movements.id, { onDelete: "cascade" }),
    workoutSetId: text("workout_set_id").references(() => workoutSets.id, {
      onDelete: "set null",
    }),
    metric: setMetric("metric").notNull(),
    value: real("value").notNull(),
    achievedAt: timestamp("achieved_at", { withTimezone: true }).notNull().defaultNow(),
    type: prEventType("type").notNull().default("pr"),
  },
  (t) => ({
    userMovementIdx: index("pr_records_user_movement_idx").on(t.userId, t.movementId, t.metric),
  }),
);

export const progressionEvents = pgTable(
  "progression_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    family: varchar("family", { length: 120 }).notNull(),
    fromMovementId: text("from_movement_id").references(() => movements.id, {
      onDelete: "set null",
    }),
    toMovementId: text("to_movement_id")
      .notNull()
      .references(() => movements.id, { onDelete: "cascade" }),
    // "movement_upgrade" (harder variation) or "equipment_change" (same
    // movement, heavier equipment — e.g. box height 20" → 24").
    kind: varchar("kind", { length: 40 }).notNull().default("movement_upgrade"),
    // Human-readable change for equipment events, e.g. '20" → 24"'.
    detail: varchar("detail", { length: 120 }),
    achievedAt: timestamp("achieved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index("progression_events_user_idx").on(t.userId, t.family),
  }),
);

// ---------------------------------------------------------------------------
// Wearable connections (OAuth)
// ---------------------------------------------------------------------------

export const wearableConnections = pgTable(
  "wearable_connections",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: wearableProvider("provider").notNull(),
    // Encrypted blobs (see lib/secretBox.ts).
    accessTokenEnc: text("access_token_enc"),
    refreshTokenEnc: text("refresh_token_enc"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    scopes: jsonb("scopes").notNull().default([]),
    externalUserId: text("external_user_id"),
    status: varchar("status", { length: 40 }).notNull().default("active"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastSyncCursor: text("last_sync_cursor"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userProviderIdx: uniqueIndex("wearable_connections_user_provider_idx").on(t.userId, t.provider),
  }),
);

// ---------------------------------------------------------------------------
// Coach <-> client linking
// ---------------------------------------------------------------------------

export const coachCodes = pgTable(
  "coach_codes",
  {
    id: text("id").primaryKey(),
    coachId: text("coach_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    code: varchar("code", { length: 24 }).notNull(),
    active: boolean("active").notNull().default(true),
    maxAttempts: integer("max_attempts").notNull().default(5),
    attemptCount: integer("attempt_count").notNull().default(0),
    // NULL = permanent code (never expires). See migration 0014.
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    codeIdx: uniqueIndex("coach_codes_code_idx").on(t.code),
    coachIdx: index("coach_codes_coach_idx").on(t.coachId),
  }),
);

// ---------------------------------------------------------------------------
// Signup email verification codes (auth table, queried outside a tenant context)
// ---------------------------------------------------------------------------

export const verificationCodes = pgTable(
  "verification_codes",
  {
    id: text("id").primaryKey(),
    email: varchar("email", { length: 320 }).notNull(),
    // HMAC-SHA256 of the 6-digit code (never stored raw — see services/verification.ts).
    codeHash: text("code_hash").notNull(),
    purpose: varchar("purpose", { length: 40 }).notNull().default("email_verify"),
    attemptCount: integer("attempt_count").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    emailPurposeIdx: index("verification_codes_email_idx").on(t.email, t.purpose, t.createdAt),
  }),
);

// ---------------------------------------------------------------------------
// BYO-AI-key settings (per-user provider + encrypted key)
// ---------------------------------------------------------------------------

export const userAiSettings = pgTable("user_ai_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  aiProvider: aiProviderEnum("ai_provider").notNull(),
  // AES-256-GCM encrypted (see lib/crypto.ts); never returned by any API.
  aiApiKeyEncrypted: text("ai_api_key_encrypted").notNull(),
  aiKeyAddedAt: timestamp("ai_key_added_at", { withTimezone: true }).notNull().defaultNow(),
  aiKeyLastVerifiedAt: timestamp("ai_key_last_verified_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
});

export const coachClientLinks = pgTable(
  "coach_client_links",
  {
    id: text("id").primaryKey(),
    coachId: text("coach_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: linkStatus("status").notNull().default("pending"),
    coachNotes: text("coach_notes"),
    clientStatus: varchar("client_status", { length: 20 }).notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    connectedAt: timestamp("connected_at", { withTimezone: true }),
  },
  (t) => ({
    linkIdx: uniqueIndex("coach_client_link_idx").on(t.coachId, t.clientId),
    clientIdx: index("coach_client_links_client_idx").on(t.clientId),
  }),
);

export const coachNoteEntries = pgTable(
  "coach_notes",
  {
    id: text("id").primaryKey(),
    coachId: text("coach_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    linkIdx: index("coach_notes_link_idx").on(t.coachId, t.clientId),
    createdIdx: index("coach_notes_created_idx").on(t.coachId, t.clientId, t.createdAt),
  }),
);

export type User = typeof users.$inferSelect;
export type ModerationReport = typeof moderationReports.$inferSelect;
export type UserBlock = typeof userBlocks.$inferSelect;
export type VerificationCode = typeof verificationCodes.$inferSelect;
export type UserAiSettings = typeof userAiSettings.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type TimelineEntry = typeof timelineEntries.$inferSelect;
export type Workout = typeof workouts.$inferSelect;
export type Benchmark = typeof benchmarks.$inferSelect;
export type Movement = typeof movements.$inferSelect;
export type WearableConnection = typeof wearableConnections.$inferSelect;
export type PrRecord = typeof prRecords.$inferSelect;
export type ProgressionEvent = typeof progressionEvents.$inferSelect;
export type CoachNoteEntry = typeof coachNoteEntries.$inferSelect;

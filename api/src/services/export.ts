import { asc, eq, inArray, or } from "drizzle-orm";
import { db } from "../db/client.js";
import {
  coachClientLinks,
  coachNoteEntries,
  goals,
  macros,
  movements,
  prRecords,
  progressionEvents,
  timelineEntries,
  users,
  wearableConnections,
  workoutParts,
  workouts,
  workoutSets,
} from "../db/schema.js";

/**
 * Complete, machine-readable copy of a user's data (GDPR / CCPA / App Store
 * data-portability). Encrypted secrets (AI keys, wearable OAuth tokens) are
 * intentionally excluded — they are credentials, not user content, and are
 * useless to the user outside the provider's dashboard.
 */

export type UserExport = {
  exportedAt: string;
  profile: Record<string, unknown>;
  timeline: Array<Record<string, unknown>>;
  workouts: Array<Record<string, unknown>>;
  macros: Array<Record<string, unknown>>;
  prs: Array<Record<string, unknown>>;
  progressions: Array<Record<string, unknown>>;
  goals: Array<Record<string, unknown>>;
  wearableConnections: Array<Record<string, unknown>>;
  coachLinks: Array<Record<string, unknown>>;
  coachNotes: Array<Record<string, unknown>>;
};

/** Profile fields the export carries — never the password hash or the email-verification state. */
async function fetchProfile(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new Error("User not found");
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    timezone: user.timezone,
    unitPreference: user.unitPreference,
    heightCm: user.heightCm,
    weightKg: user.weightKg,
    coachingDetails: user.coachingDetails,
    healthConsentAgreedAt: user.healthConsentAgreedAt,
    createdAt: user.createdAt,
  };
}

async function fetchTimeline(userId: string) {
  const entries = await db
    .select()
    .from(timelineEntries)
    .where(eq(timelineEntries.userId, userId))
    .orderBy(asc(timelineEntries.entryDate));
  return entries.map((e) => ({
    id: e.id,
    entryDate: e.entryDate,
    entryType: e.entryType,
    source: e.source,
    confidence: e.confidence,
    payload: e.payload,
    createdAt: e.createdAt,
  }));
}

/** Workouts with their parts and sets, fetched level by level — the ids of one
 *  level are the lookup key for the next, so this cannot be three queries. */
async function fetchWorkoutTree(userId: string) {
  const wods = await db
    .select()
    .from(workouts)
    .where(eq(workouts.userId, userId))
    .orderBy(asc(workouts.completedAt));

  const wodIds = wods.map((w) => w.id);
  const parts = wodIds.length
    ? await db.select().from(workoutParts).where(inArray(workoutParts.workoutId, wodIds))
    : [];
  const partIds = parts.map((p) => p.id);
  const sets = partIds.length
    ? await db.select().from(workoutSets).where(inArray(workoutSets.workoutPartId, partIds))
    : [];

  return wods.map((w) => ({
    id: w.id,
    title: w.title,
    startedAt: w.startedAt,
    completedAt: w.completedAt,
    notes: w.notes,
    benchmarkId: w.benchmarkId,
    benchmarkValue: w.benchmarkValue,
    parts: parts
      .filter((p) => p.workoutId === w.id)
      .map((p) => ({
        name: p.name,
        type: p.type,
        rounds: p.rounds,
        timeCapSeconds: p.timeCapSeconds,
        durationSeconds: p.durationSeconds,
        result: p.result,
        notes: p.notes,
        sets: sets
          .filter((s) => s.workoutPartId === p.id)
          .map((s) => ({
            movementId: s.movementId,
            movementRaw: s.movementRaw,
            reps: s.reps,
            weightKg: s.weightKg,
            e1rmKg: s.e1rmKg,
            distanceM: s.distanceM,
            durationSeconds: s.durationSeconds,
            rounds: s.rounds,
            notes: s.notes,
          })),
      })),
  }));
}

async function fetchMacros(userId: string) {
  const macroRows = await db
    .select()
    .from(macros)
    .where(eq(macros.userId, userId))
    .orderBy(asc(macros.entryDate));
  return macroRows.map((m) => ({
    id: m.id,
    entryDate: m.entryDate,
    mealName: m.mealName,
    calories: m.calories,
    proteinG: m.proteinG,
    carbsG: m.carbsG,
    fatG: m.fatG,
    createdAt: m.createdAt,
  }));
}

async function fetchPrs(userId: string) {
  const prs = await db
    .select({
      id: prRecords.id,
      movement: movements.canonicalName,
      metric: prRecords.metric,
      value: prRecords.value,
      achievedAt: prRecords.achievedAt,
      type: prRecords.type,
    })
    .from(prRecords)
    .innerJoin(movements, eq(prRecords.movementId, movements.id))
    .where(eq(prRecords.userId, userId))
    .orderBy(asc(prRecords.achievedAt));
  return prs;
}

async function fetchProgressions(userId: string) {
  return db
    .select({
      id: progressionEvents.id,
      family: progressionEvents.family,
      fromMovement: movements.canonicalName,
      achievedAt: progressionEvents.achievedAt,
    })
    .from(progressionEvents)
    .leftJoin(movements, eq(progressionEvents.fromMovementId, movements.id))
    .where(eq(progressionEvents.userId, userId))
    .orderBy(asc(progressionEvents.achievedAt));
}

async function fetchGoals(userId: string) {
  return db.select().from(goals).where(eq(goals.userId, userId)).orderBy(asc(goals.createdAt));
}

async function fetchWearables(userId: string) {
  return db
    .select({
      provider: wearableConnections.provider,
      status: wearableConnections.status,
      externalUserId: wearableConnections.externalUserId,
      lastSyncedAt: wearableConnections.lastSyncedAt,
      createdAt: wearableConnections.createdAt,
    })
    .from(wearableConnections)
    .where(eq(wearableConnections.userId, userId));
}

/** Links where the user is the coach or the client (roles resolved client-side). */
async function fetchCoachLinks(userId: string) {
  return db
    .select()
    .from(coachClientLinks)
    .where(or(eq(coachClientLinks.coachId, userId), eq(coachClientLinks.clientId, userId)));
}

async function fetchCoachNotes(userId: string) {
  return db
    .select()
    .from(coachNoteEntries)
    .where(or(eq(coachNoteEntries.coachId, userId), eq(coachNoteEntries.clientId, userId)));
}

/**
 * Everything a person has in Ticket, in one JSON document. The fetcher list
 * below is the export's manifest — adding a section means adding a fetcher
 * here, not finding the right spot in a hundred-line function.
 */
export async function gatherUserExport(userId: string): Promise<UserExport> {
  const profile = await fetchProfile(userId);
  const timeline = await fetchTimeline(userId);
  const workoutTree = await fetchWorkoutTree(userId);
  const macroRows = await fetchMacros(userId);
  const prs = await fetchPrs(userId);
  const progressions = await fetchProgressions(userId);
  const goalRows = await fetchGoals(userId);
  const wearables = await fetchWearables(userId);
  const linkRows = await fetchCoachLinks(userId);
  const notes = await fetchCoachNotes(userId);

  return {
    exportedAt: new Date().toISOString(),
    profile,
    timeline,
    workouts: workoutTree,
    macros: macroRows,
    prs,
    progressions,
    goals: goalRows,
    wearableConnections: wearables,
    coachLinks: linkRows,
    coachNotes: notes,
  };
}

// ---------------------------------------------------------------------------
// CSV serialization (pure — unit-tested without a DB)
// ---------------------------------------------------------------------------

export function csvEscape(v: unknown): string {
  const s = v == null ? "" : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]!);
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(","));
  }
  return lines.join("\n");
}

/** Flatten a gathered export into a uniform, human-readable CSV. */
export function exportToCsv(exp: UserExport): string {
  type Row = Record<string, unknown>;
  const rows: Row[] = [];

  for (const t of exp.timeline) {
    rows.push({
      kind: "log",
      date: t.entryDate,
      type: t.entryType,
      source: t.source,
      name: "",
      value: "",
      unit: "",
      detail: summarizeEntry(t),
    });
  }
  for (const m of exp.macros) {
    rows.push({
      kind: "macro",
      date: m.entryDate,
      type: "macros",
      source: "",
      name: m.mealName ?? "",
      value: m.calories ?? "",
      unit: "kcal",
      detail: `P ${m.proteinG ?? 0}g · C ${m.carbsG ?? 0}g · F ${m.fatG ?? 0}g`,
    });
  }
  for (const p of exp.prs) {
    rows.push({
      kind: "pr",
      date: String(p.achievedAt).slice(0, 10),
      type: "pr",
      source: "",
      name: p.movement,
      value: p.value,
      unit: p.metric,
      detail: p.type,
    });
  }
  for (const g of exp.goals) {
    rows.push({
      kind: "goal",
      date: g.deadline ?? "",
      type: "goal",
      source: "",
      name: g.name,
      value: g.currentValue ?? "",
      unit: g.targetUnit,
      detail: `${g.status} · target ${g.targetValue}`,
    });
  }

  // Deterministic column order + explicit header (stable even when empty).
  const columns = ["kind", "date", "type", "source", "name", "value", "unit", "detail"];
  const lines = [columns.join(",")];
  for (const row of rows) {
    lines.push(columns.map((c) => csvEscape(row[c])).join(","));
  }
  return lines.join("\n");
}

function summarizeEntry(t: Record<string, unknown>): string {
  const type = String(t.entryType ?? "");
  if (type === "workout") return "Workout logged";
  if (type === "macros") return "Macros logged";
  if (type === "note") return String(t.payload ?? "");
  return type;
}

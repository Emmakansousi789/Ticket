import { and, count, desc, eq, gte, inArray } from "drizzle-orm";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import {
  coachClientLinks,
  goals,
  userBlocks,
  prRecords,
  timelineEntries,
  users,
} from "../db/schema.js";

/**
 * Coach-dashboard logic. The pure helpers are unit-testable without a DB; the
 * query assembles the enriched client list (last activity, PR/goal counts, and
 * an inactivity flag) for the Coach tab.
 */

const DAY_MS = 86_400_000;

/** Whole days since a timestamp, or null when there is no timestamp. */
export function daysSince(ts: Date | null | undefined, now: Date = new Date()): number | null {
  if (!ts) return null;
  return Math.floor((now.getTime() - ts.getTime()) / DAY_MS);
}

/**
 * Inactive = no log at all, or no log within the threshold (default 3 days).
 * The boundary is inclusive: exactly `threshold` days without a log flags the
 * client.
 */
export function isInactive(
  lastLoggedAt: Date | null | undefined,
  now: Date = new Date(),
  thresholdDays: number = env.COACH_INACTIVE_THRESHOLD_DAYS,
): boolean {
  const days = daysSince(lastLoggedAt, now);
  return days == null || days >= thresholdDays;
}

export type ClientStat = {
  lastLoggedAt: Date | null;
  prCount30: number;
  activeGoalCount: number;
};

/** Pure shaping: fold per-client stats into the final card payload. */
export function enrichClient(
  client: {
    id: string;
    displayName: string;
    email: string;
    coachNotes: string | null;
    clientStatus: string;
  },
  stats: ClientStat,
  now: Date = new Date(),
): {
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
} {
  return {
    id: client.id,
    displayName: client.displayName,
    email: client.email,
    lastLoggedAt: stats.lastLoggedAt ? stats.lastLoggedAt.toISOString() : null,
    daysSinceLastLog: daysSince(stats.lastLoggedAt, now),
    inactive: isInactive(stats.lastLoggedAt, now),
    prCount30: stats.prCount30,
    activeGoals: stats.activeGoalCount,
    coachNotes: client.coachNotes,
    clientStatus: client.clientStatus,
  };
}

export type CoachClientRow = ReturnType<typeof enrichClient>;

/**
 * Enriched client list for the authenticated coach. One round-trip per metric
 * (latest log, PRs in 30 days, active goals), then merged in JS so the SQL
 * stays readable and the merge is unit-testable via `enrichClient`.
 */
export async function queryCoachClients(coachId: string): Promise<CoachClientRow[]> {
  const since30 = new Date(Date.now() - 30 * DAY_MS);

  const links = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      email: users.email,
      coachNotes: coachClientLinks.coachNotes,
      clientStatus: coachClientLinks.clientStatus,
    })
    .from(coachClientLinks)
    .innerJoin(users, eq(coachClientLinks.clientId, users.id))
    .where(and(eq(coachClientLinks.coachId, coachId), eq(coachClientLinks.status, "active")))
    .orderBy(desc(coachClientLinks.connectedAt));

  if (links.length === 0) return [];

  const blockedRows = await db
    .select({ blockedId: userBlocks.blockedId })
    .from(userBlocks)
    .where(eq(userBlocks.blockerId, coachId));
  const blockedIds = new Set(blockedRows.map((row) => row.blockedId));
  const visibleLinks = links.filter((link) => !blockedIds.has(link.id));
  if (visibleLinks.length === 0) return [];

  const clientIds = visibleLinks.map((l) => l.id);

  const lastLogs = await db
    .select({ userId: timelineEntries.userId, last: timelineEntries.entryDate })
    .from(timelineEntries)
    .where(inArray(timelineEntries.userId, clientIds))
    .orderBy(desc(timelineEntries.entryDate));

  // Build per-client latest log (the list above is sorted desc, so first wins).
  const lastLogMap = new Map<string, Date>();
  for (const row of lastLogs) {
    if (!lastLogMap.has(row.userId)) lastLogMap.set(row.userId, row.last);
  }

  const prRows = await db
    .select({ userId: prRecords.userId, n: count() })
    .from(prRecords)
    .where(and(gte(prRecords.achievedAt, since30), inArray(prRecords.userId, clientIds)))
    .groupBy(prRecords.userId);

  const goalRows = await db
    .select({ userId: goals.userId, n: count() })
    .from(goals)
    .where(and(eq(goals.status, "active"), inArray(goals.userId, clientIds)))
    .groupBy(goals.userId);

  const prMap = new Map(prRows.map((r) => [r.userId, r.n]));
  const goalMap = new Map(goalRows.map((r) => [r.userId, r.n]));

  return visibleLinks.map((c) =>
    enrichClient(
      {
        id: c.id,
        displayName: c.displayName,
        email: c.email,
        coachNotes: c.coachNotes,
        clientStatus: c.clientStatus,
      },
      {
        lastLoggedAt: lastLogMap.get(c.id) ?? null,
        prCount30: prMap.get(c.id) ?? 0,
        activeGoalCount: goalMap.get(c.id) ?? 0,
      },
    ),
  );
}

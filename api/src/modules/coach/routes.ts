import type { FastifyInstance } from "fastify";
import { aliasedTable, and, asc, count, desc, eq, gte, lte, ne } from "drizzle-orm";
import { z } from "zod";
import { env } from "../../config/env.js";
import { db } from "../../db/client.js";
import {
  coachClientLinks,
  coachCodes,
  coachNoteEntries,
  goals,
  macros,
  movements,
  prRecords,
  progressionEvents,
  timelineEntries,
  users,
  workouts,
} from "../../db/schema.js";
import { serializeGoal } from "../goals/routes.js";
import { queryCoachClients } from "../../services/coachDashboard.js";
import { computeCompliance } from "../../services/adherence.js";
import { redeemCoachCode } from "../../services/coachLink.js";
import { Errors } from "../../lib/errors.js";
import { toDateKey } from "../../lib/dates.js";
import { HEALTH_ENTRY_TYPES } from "../../lib/healthTypes.js";
import { coachCode, id } from "../../lib/id.js";
import { parseBody, parseParams, uuidSchema } from "../../lib/validate.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { requireActiveLink } from "../../middleware/coachAccess.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { moderateUserText } from "../../services/moderation.js";
import {
  deserializeHealthPayload,
  loadTimelineDetail,
  serializeTimelineEntry,
} from "../../services/timeline.js";
import type { TimelineEntry } from "../../db/schema.js";
import { isHealthEntryType } from "../../lib/healthTypes.js";

const connectSchema = z.object({
  code: z.string().trim().min(4).max(24).toUpperCase(),
});

const patchClientSchema = z.object({
  coachNotes: z.string().max(5000).optional(),
  clientStatus: z.enum(["active", "paused", "archived"]).optional(),
});

const createNoteSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

const patchNoteSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

function serializeCoachNote(n: typeof coachNoteEntries.$inferSelect) {
  return {
    id: n.id,
    body: n.body,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}

/** Whether two timestamps fall on the same calendar day (server-local). */
function sameLocalDay(a: Date, b: Date): boolean {
  return toDateKey(a) === toDateKey(b);
}

/** Shared PR row shape: movement name + metric + value, newest first. */
function selectClientPrs(clientId: string, limit: number) {
  return db
    .select({
      id: prRecords.id,
      movement: movements.canonicalName,
      metric: prRecords.metric,
      value: prRecords.value,
      achievedAt: prRecords.achievedAt,
    })
    .from(prRecords)
    .innerJoin(movements, eq(prRecords.movementId, movements.id))
    .where(eq(prRecords.userId, clientId))
    .orderBy(desc(prRecords.achievedAt))
    .limit(limit);
}

/** Serialize timeline entries with their rich workout/macro detail attached. */
async function withDetail(entries: TimelineEntry[]) {
  return Promise.all(
    entries.map(async (e) => ({
      ...serializeTimelineEntry(e),
      detail: await loadTimelineDetail(e),
    })),
  );
}

/** Shape a wearable-health timeline entry into a trend point. */
function toHealthTrendPoint(e: TimelineEntry) {
  return {
    date: toDateKey(e.entryDate),
    type: e.entryType,
    source: e.source,
    data: deserializeHealthPayload(e.payload),
  };
}

/** Build the recovery/sleep trend rows for a client overview. */
function buildRecoveryTrend(healthRows: TimelineEntry[]) {
  return healthRows.filter((e) => isHealthEntryType(e.entryType)).map(toHealthTrendPoint);
}

const rangeSchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
});

const limitSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

const logsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function coachRoutes(app: FastifyInstance): Promise<void> {
  // ---- Coach: generate an invitation code (one permanent code per coach) ----
  app.post(
    "/coach/codes",
    { preHandler: [requireRole("coach"), rateLimit({ windowMs: 60_000, max: 10 })] },
    async (req, reply) => {
      // Return the coach's existing permanent code instead of minting a new
      // expiring one each call.
      const [existing] = await db
        .select()
        .from(coachCodes)
        .where(and(eq(coachCodes.coachId, req.auth.sub), eq(coachCodes.active, true)))
        .orderBy(desc(coachCodes.createdAt))
        .limit(1);
      if (existing) {
        return reply.send({ code: existing.code, permanent: true, expiresAt: null });
      }

      const [row] = await db
        .insert(coachCodes)
        .values({
          id: id(),
          coachId: req.auth.sub,
          code: coachCode(),
          active: true,
          maxAttempts: env.COACH_CODE_MAX_ATTEMPTS,
          expiresAt: null,
        })
        .returning();
      return reply.code(201).send({ code: row!.code, permanent: true, expiresAt: null });
    },
  );

  // ---- Client: redeem a coach code ----
  app.post(
    "/coach/connect",
    { preHandler: [requireAuth, rateLimit({ windowMs: 60_000, max: 10 })] },
    async (req, reply) => {
      const body = parseBody(connectSchema, req.body);
      const { status, link, coach } = await redeemCoachCode(body.code, req.auth.sub);
      // Include the coach's name so the client can show a confirmation modal.
      if (status === "already_connected") {
        return reply.send({ status, coachName: coach.displayName, link });
      }
      return reply.code(201).send({ status, coachName: coach.displayName, link });
    },
  );

  // ---- Any user: the coach I'm linked to (personal accounts) ----
  app.get("/coach/my-coach", { preHandler: requireAuth }, async (req) => {
    const [link] = await db
      .select({
        connectedAt: coachClientLinks.connectedAt,
        coach: {
          id: users.id,
          displayName: users.displayName,
          email: users.email,
        },
      })
      .from(coachClientLinks)
      .innerJoin(users, eq(coachClientLinks.coachId, users.id))
      .where(
        and(eq(coachClientLinks.clientId, req.auth.sub), eq(coachClientLinks.status, "active")),
      )
      .limit(1);
    return { coach: link?.coach ?? null, connectedAt: link?.connectedAt ?? null };
  });

  // ---- Any user: disconnect from my coach ----
  app.delete("/coach/my-coach", { preHandler: requireAuth }, async (req) => {
    await db
      .update(coachClientLinks)
      .set({ status: "revoked" })
      .where(
        and(eq(coachClientLinks.clientId, req.auth.sub), eq(coachClientLinks.status, "active")),
      );
    return { ok: true };
  });

  // ---- Coach: list clients (enriched with activity + PR/goal counts) ----
  app.get("/coach/clients", { preHandler: requireRole("coach") }, async (req) => {
    const clients = await queryCoachClients(req.auth.sub);
    return { clients };
  });

  // ---- Coach: update client notes and/or status ----
  app.patch(
    "/coach/clients/:clientId",
    { preHandler: [requireRole("coach"), rateLimit({ windowMs: 60_000, max: 30 })] },
    async (req) => {
      const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
      await requireActiveLink(req.auth.sub, clientId);
      const body = parseBody(patchClientSchema, req.body);
      const updates: Record<string, unknown> = {};
      if (body.coachNotes !== undefined) updates.coachNotes = body.coachNotes;
      if (body.clientStatus !== undefined) updates.clientStatus = body.clientStatus;
      if (Object.keys(updates).length === 0) return { ok: true };
      await db
        .update(coachClientLinks)
        .set(updates)
        .where(
          and(eq(coachClientLinks.coachId, req.auth.sub), eq(coachClientLinks.clientId, clientId)),
        );
      return { ok: true };
    },
  );

  // ---- Coach: note journal (dated notes per client) ----
  app.get("/coach/clients/:clientId/notes", { preHandler: requireRole("coach") }, async (req) => {
    const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
    await requireActiveLink(req.auth.sub, clientId);
    const rows = await db
      .select()
      .from(coachNoteEntries)
      .where(
        and(eq(coachNoteEntries.coachId, req.auth.sub), eq(coachNoteEntries.clientId, clientId)),
      )
      .orderBy(desc(coachNoteEntries.createdAt));
    return { notes: rows.map(serializeCoachNote) };
  });

  app.post(
    "/coach/clients/:clientId/notes",
    { preHandler: [requireRole("coach"), rateLimit({ windowMs: 60_000, max: 60 })] },
    async (req, reply) => {
      const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
      await requireActiveLink(req.auth.sub, clientId);
      const body = parseBody(createNoteSchema, req.body);
      const safeBody = moderateUserText(body.body);

      // One note per coach-client-day: if the latest note is already from today,
      // append to it instead of spawning a separate card.
      const [latest] = await db
        .select()
        .from(coachNoteEntries)
        .where(
          and(eq(coachNoteEntries.coachId, req.auth.sub), eq(coachNoteEntries.clientId, clientId)),
        )
        .orderBy(desc(coachNoteEntries.createdAt))
        .limit(1);

      const now = new Date();
      if (latest && sameLocalDay(latest.createdAt, now)) {
        const [row] = await db
          .update(coachNoteEntries)
          .set({ body: `${latest.body}\n\n${safeBody}`, updatedAt: now })
          .where(eq(coachNoteEntries.id, latest.id))
          .returning();
        return reply.send({ note: serializeCoachNote(row!), merged: true });
      }

      const [row] = await db
        .insert(coachNoteEntries)
        .values({
          id: id(),
          coachId: req.auth.sub,
          clientId,
          body: safeBody,
        })
        .returning();
      return reply.code(201).send({ note: serializeCoachNote(row!), merged: false });
    },
  );

  app.patch(
    "/coach/clients/:clientId/notes/:noteId",
    { preHandler: [requireRole("coach"), rateLimit({ windowMs: 60_000, max: 60 })] },
    async (req) => {
      const { clientId, noteId } = parseParams(
        z.object({ clientId: uuidSchema, noteId: uuidSchema }),
        req.params,
      );
      await requireActiveLink(req.auth.sub, clientId);
      const body = parseBody(patchNoteSchema, req.body);
      const safeBody = moderateUserText(body.body);
      const [row] = await db
        .update(coachNoteEntries)
        .set({ body: safeBody, updatedAt: new Date() })
        .where(
          and(
            eq(coachNoteEntries.id, noteId),
            eq(coachNoteEntries.coachId, req.auth.sub),
            eq(coachNoteEntries.clientId, clientId),
          ),
        )
        .returning();
      if (!row) throw Errors.notFound("Note not found");
      return { note: serializeCoachNote(row) };
    },
  );

  app.delete(
    "/coach/clients/:clientId/notes/:noteId",
    { preHandler: requireRole("coach") },
    async (req) => {
      const { clientId, noteId } = parseParams(
        z.object({ clientId: uuidSchema, noteId: uuidSchema }),
        req.params,
      );
      await requireActiveLink(req.auth.sub, clientId);
      const deleted = await db
        .delete(coachNoteEntries)
        .where(
          and(
            eq(coachNoteEntries.id, noteId),
            eq(coachNoteEntries.coachId, req.auth.sub),
            eq(coachNoteEntries.clientId, clientId),
          ),
        )
        .returning({ id: coachNoteEntries.id });
      if (deleted.length === 0) throw Errors.notFound("Note not found");
      return { ok: true };
    },
  );

  // ---- Coach: a client's paginated raw log history ----
  app.get("/coach/clients/:clientId/logs", { preHandler: requireRole("coach") }, async (req) => {
    const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
    await requireActiveLink(req.auth.sub, clientId);
    const { limit, offset } = parseBody(logsQuerySchema, req.query);

    const [[totalRow], entries] = await Promise.all([
      db.select({ n: count() }).from(timelineEntries).where(eq(timelineEntries.userId, clientId)),
      db
        .select()
        .from(timelineEntries)
        .where(eq(timelineEntries.userId, clientId))
        .orderBy(desc(timelineEntries.entryDate), desc(timelineEntries.createdAt))
        .limit(limit)
        .offset(offset),
    ]);

    const total = totalRow?.n ?? 0;
    return {
      entries: await withDetail(entries),
      total,
      offset,
      hasMore: offset + entries.length < total,
    };
  });

  // ---- Coach: a client's full overview (logs, PRs, goals, trends) ----
  app.get(
    "/coach/clients/:clientId/overview",
    { preHandler: requireRole("coach") },
    async (req) => {
      const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
      await requireActiveLink(req.auth.sub, clientId);

      const since30 = new Date(Date.now() - 30 * 86_400_000);
      const since14 = new Date(Date.now() - 14 * 86_400_000);

      const [recentEntries, prs, goalRows, macroRows, healthRows] = await Promise.all([
        db
          .select()
          .from(timelineEntries)
          .where(and(eq(timelineEntries.userId, clientId), gte(timelineEntries.entryDate, since30)))
          .orderBy(desc(timelineEntries.entryDate), desc(timelineEntries.createdAt))
          .limit(100),
        selectClientPrs(clientId, 100),
        db
          .select()
          .from(goals)
          .where(and(eq(goals.userId, clientId), ne(goals.status, "abandoned")))
          .orderBy(asc(goals.status), desc(goals.createdAt)),
        db
          .select({
            entryDate: macros.entryDate,
            calories: macros.calories,
            proteinG: macros.proteinG,
            carbsG: macros.carbsG,
            fatG: macros.fatG,
          })
          .from(macros)
          .where(and(eq(macros.userId, clientId), gte(macros.entryDate, since30)))
          .orderBy(desc(macros.entryDate)),
        db
          .select()
          .from(timelineEntries)
          .where(and(eq(timelineEntries.userId, clientId), gte(timelineEntries.entryDate, since14)))
          .orderBy(desc(timelineEntries.entryDate))
          .limit(500),
      ]);

      const recentLogs = await withDetail(recentEntries);

      const recoveryTrend = buildRecoveryTrend(healthRows);

      // Planned vs hit: active goals are the plan, achieved goals are the hits.
      const compliance = computeCompliance(
        goalRows.filter((g) => g.status === "active").length,
        goalRows.filter((g) => g.status === "achieved").length,
      );

      return {
        recentLogs,
        prs,
        goals: goalRows.map(serializeGoal),
        compliance,
        macroTrend: macroRows.map((m) => ({
          date: toDateKey(m.entryDate),
          calories: m.calories,
          proteinG: m.proteinG,
          carbsG: m.carbsG,
          fatG: m.fatG,
        })),
        recoveryTrend,
      };
    },
  );

  // ---- Coach: a client's timeline (with workout/macro detail) ----
  app.get(
    "/coach/clients/:clientId/timeline",
    { preHandler: requireRole("coach") },
    async (req) => {
      const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
      await requireActiveLink(req.auth.sub, clientId);
      const { from, to, limit } = parseBody(rangeSchema, req.query);
      const conditions = [eq(timelineEntries.userId, clientId)];
      if (from) conditions.push(gte(timelineEntries.entryDate, new Date(`${from}T00:00:00Z`)));
      if (to) conditions.push(lte(timelineEntries.entryDate, new Date(`${to}T00:00:00Z`)));

      const entries = await db
        .select()
        .from(timelineEntries)
        .where(and(...conditions))
        .orderBy(desc(timelineEntries.entryDate), desc(timelineEntries.createdAt))
        .limit(limit);

      return { entries: await withDetail(entries) };
    },
  );

  // ---- Coach: a client's PRs ----
  app.get("/coach/clients/:clientId/prs", { preHandler: requireRole("coach") }, async (req) => {
    const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
    await requireActiveLink(req.auth.sub, clientId);
    const { limit } = parseBody(limitSchema, req.query);
    const prs = await selectClientPrs(clientId, limit);
    return { prs };
  });

  // ---- Coach: a client's goals ----
  app.get("/coach/clients/:clientId/goals", { preHandler: requireRole("coach") }, async (req) => {
    const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
    await requireActiveLink(req.auth.sub, clientId);
    const rows = await db
      .select()
      .from(goals)
      .where(and(eq(goals.userId, clientId), ne(goals.status, "abandoned")))
      .orderBy(asc(goals.status), desc(goals.createdAt));
    return { goals: rows.map(serializeGoal) };
  });

  // ---- Coach: a client's progression upgrades ----
  app.get(
    "/coach/clients/:clientId/progressions",
    { preHandler: requireRole("coach") },
    async (req) => {
      const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
      await requireActiveLink(req.auth.sub, clientId);
      const { limit } = parseBody(limitSchema, req.query);
      const fromMovement = aliasedTable(movements, "from_movement");
      const toMovement = aliasedTable(movements, "to_movement");
      const rows = await db
        .select({
          id: progressionEvents.id,
          family: progressionEvents.family,
          fromMovement: fromMovement.canonicalName,
          toMovement: toMovement.canonicalName,
          achievedAt: progressionEvents.achievedAt,
        })
        .from(progressionEvents)
        .leftJoin(fromMovement, eq(progressionEvents.fromMovementId, fromMovement.id))
        .innerJoin(toMovement, eq(progressionEvents.toMovementId, toMovement.id))
        .where(eq(progressionEvents.userId, clientId))
        .orderBy(desc(progressionEvents.achievedAt))
        .limit(limit);
      return { progressions: rows };
    },
  );

  // ---- Coach: a client's at-a-glance summary ----
  app.get("/coach/clients/:clientId/summary", { preHandler: requireRole("coach") }, async (req) => {
    const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
    await requireActiveLink(req.auth.sub, clientId);

    const since30 = new Date(Date.now() - 30 * 86_400_000);
    const since7 = new Date(Date.now() - 7 * 86_400_000);

    const [[workoutRow], [macroRow], goalRows, recentPrs, healthEntries] = await Promise.all([
      db
        .select({ n: count() })
        .from(workouts)
        .where(and(eq(workouts.userId, clientId), gte(workouts.completedAt, since30))),
      db
        .select({ n: count() })
        .from(macros)
        .where(and(eq(macros.userId, clientId), gte(macros.entryDate, since30))),
      db
        .select({ status: goals.status })
        .from(goals)
        .where(and(eq(goals.userId, clientId), ne(goals.status, "abandoned"))),
      selectClientPrs(clientId, 5),
      db
        .select()
        .from(timelineEntries)
        .where(and(eq(timelineEntries.userId, clientId), gte(timelineEntries.entryDate, since7)))
        .orderBy(desc(timelineEntries.entryDate))
        .limit(500),
    ]);

    const health = buildRecoveryTrend(healthEntries);

    const compliance = computeCompliance(
      goalRows.filter((g) => g.status === "active").length,
      goalRows.filter((g) => g.status === "achieved").length,
    );

    return {
      workoutCount30: workoutRow?.n ?? 0,
      macroCount30: macroRow?.n ?? 0,
      compliance,
      recentPrs,
      healthLast7Days: health,
    };
  });

  // ---- Coach: client identity ----
  app.get("/coach/clients/:clientId", { preHandler: requireRole("coach") }, async (req) => {
    const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
    await requireActiveLink(req.auth.sub, clientId);
    const [client] = await db
      .select({ id: users.id, displayName: users.displayName, email: users.email })
      .from(users)
      .where(eq(users.id, clientId))
      .limit(1);
    if (!client) throw Errors.notFound("Client not found");
    return { client };
  });

  // ---- Coach: revoke a link ----
  app.delete("/coach/clients/:clientId", { preHandler: requireRole("coach") }, async (req) => {
    const { clientId } = parseParams(z.object({ clientId: uuidSchema }), req.params);
    await db
      .update(coachClientLinks)
      .set({ status: "revoked" })
      .where(
        and(eq(coachClientLinks.coachId, req.auth.sub), eq(coachClientLinks.clientId, clientId)),
      );
    return { ok: true };
  });
}

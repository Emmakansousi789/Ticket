import type { FastifyInstance } from "fastify";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/client.js";
import { timelineEntries } from "../../db/schema.js";
import { Errors } from "../../lib/errors.js";
import { toDateKey } from "../../lib/dates.js";
import { parseBody, parseParams, uuidSchema } from "../../lib/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import {
  deleteTimelineEntry,
  deserializeHealthPayload,
  loadTimelineDetail,
  serializeTimelineEntry,
} from "../../services/timeline.js";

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

export async function timelineRoutes(app: FastifyInstance): Promise<void> {
  app.get("/timeline", { preHandler: requireAuth }, async (req) => {
    const { from, to, limit } = parseBody(rangeSchema, req.query);
    const conditions = [eq(timelineEntries.userId, req.auth.sub)];
    if (from) conditions.push(gte(timelineEntries.entryDate, new Date(`${from}T00:00:00Z`)));
    if (to) conditions.push(lte(timelineEntries.entryDate, new Date(`${to}T00:00:00Z`)));

    const entries = await db
      .select()
      .from(timelineEntries)
      .where(and(...conditions))
      .orderBy(desc(timelineEntries.entryDate), desc(timelineEntries.createdAt))
      .limit(limit);

    return { entries: entries.map(serializeTimelineEntry) };
  });

  app.get("/timeline/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = parseParams(z.object({ id: uuidSchema }), req.params);
    const [entry] = await db
      .select()
      .from(timelineEntries)
      .where(and(eq(timelineEntries.id, id), eq(timelineEntries.userId, req.auth.sub)))
      .limit(1);
    if (!entry) throw Errors.notFound("Entry not found");

    const detail = await loadTimelineDetail(entry);
    return { entry: serializeTimelineEntry(entry), detail };
  });

  // Undo for the "Logged … · Undo" toast. Additive: deletes only the caller's
  // own entry; PR history and progression events are intentionally preserved.
  app.delete("/timeline/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = parseParams(z.object({ id: uuidSchema }), req.params);
    const deleted = await deleteTimelineEntry(req.auth.sub, id);
    if (!deleted) throw Errors.notFound("Entry not found");
    return { ok: true };
  });
}

import type { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/client.js";
import { workoutParts, workoutThreads, workouts, workoutSets } from "../../db/schema.js";
import { Errors } from "../../lib/errors.js";
import { parseBody } from "../../lib/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import { parsedPartSchema, type ParsedWorkout } from "../../services/parser.js";
import { saveWorkout } from "../../services/timeline.js";
import { loadThreadHistory } from "../../services/workoutThreads.js";
import { parseParams, uuidSchema } from "../../lib/validate.js";

const manualWorkoutSchema = z.object({
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  completedAt: z.string().datetime().optional(),
  title: z.string().max(200).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  parts: z.array(parsedPartSchema).min(1),
});

export async function workoutRoutes(app: FastifyInstance): Promise<void> {
  app.post("/workouts", { preHandler: requireAuth }, async (req, reply) => {
    const body = parseBody(manualWorkoutSchema, req.body);
    const workout: ParsedWorkout = {
      entryType: "workout",
      entryDate: body.entryDate,
      title: body.title ?? null,
      notes: body.notes ?? null,
      parts: body.parts,
      contextTags: [],
      benchmarkName: null,
    };
    const achievedAt = body.completedAt ? new Date(body.completedAt) : new Date();
    const saved = await saveWorkout(req.auth.sub, workout, "manual", 1, achievedAt);
    return reply.code(201).send(saved);
  });

  app.get("/workouts", { preHandler: requireAuth }, async (req) => {
    const { limit } = parseBody(
      z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) }),
      req.query,
    );
    const rows = await db
      .select({
        id: workouts.id,
        title: workouts.title,
        completedAt: workouts.completedAt,
        createdAt: workouts.createdAt,
      })
      .from(workouts)
      .where(eq(workouts.userId, req.auth.sub))
      .orderBy(desc(workouts.completedAt))
      .limit(limit);
    return { workouts: rows };
  });

  app.get("/workouts/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = parseParams(z.object({ id: uuidSchema }), req.params);
    const [w] = await db
      .select()
      .from(workouts)
      .where(and(eq(workouts.id, id), eq(workouts.userId, req.auth.sub)))
      .limit(1);
    if (!w) throw Errors.notFound("Workout not found");

    const parts = await db
      .select()
      .from(workoutParts)
      .where(eq(workoutParts.workoutId, w.id))
      .orderBy(workoutParts.order);
    const partsWithSets = await Promise.all(
      parts.map(async (p) => {
        const sets = await db
          .select()
          .from(workoutSets)
          .where(eq(workoutSets.workoutPartId, p.id))
          .orderBy(workoutSets.order);
        return { ...p, sets };
      }),
    );
    return { workout: w, parts: partsWithSets };
  });

  // History of a workout thread: every linked log of the same core workout,
  // chronological, with the movement/weight/time summaries per session.
  app.get("/workouts/threads/:threadId", { preHandler: requireAuth }, async (req) => {
    const { threadId } = parseParams(z.object({ threadId: uuidSchema }), req.params);
    const [owned] = await db
      .select({ id: workoutThreads.id })
      .from(workoutThreads)
      .where(and(eq(workoutThreads.id, threadId), eq(workoutThreads.userId, req.auth.sub)))
      .limit(1);
    if (!owned) throw Errors.notFound("Workout history not found");
    return loadThreadHistory(threadId);
  });
}

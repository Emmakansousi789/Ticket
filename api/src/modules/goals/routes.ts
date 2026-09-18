import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/client.js";
import { goals } from "../../db/schema.js";
import { Errors } from "../../lib/errors.js";
import { toDateKey } from "../../lib/dates.js";
import { id } from "../../lib/id.js";
import { parseBody, parseParams, uuidSchema } from "../../lib/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import { isAchieved } from "../../services/goals.js";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const goalFields = {
  type: z.enum(["lift", "benchmark_wod", "race_time", "body_comp", "custom"]),
  name: z.string().trim().min(1).max(200),
  targetValue: z.number().positive().max(1_000_000),
  targetUnit: z.string().trim().min(1).max(40),
  currentValue: z.number().nonnegative().max(1_000_000).nullable(),
  deadline: dateKey.nullable(),
};

const createGoalSchema = z.object({
  ...goalFields,
  currentValue: goalFields.currentValue.optional(),
  deadline: goalFields.deadline.optional(),
});

const patchGoalSchema = z
  .object({
    ...goalFields,
    currentValue: goalFields.currentValue.optional(),
    deadline: goalFields.deadline.optional(),
    status: z.enum(["active", "achieved", "abandoned"]).optional(),
  })
  .partial();

const listQuerySchema = z.object({
  status: z.enum(["active", "achieved", "abandoned"]).optional(),
});

export function serializeGoal(g: typeof goals.$inferSelect) {
  return {
    id: g.id,
    type: g.type,
    name: g.name,
    targetValue: g.targetValue,
    targetUnit: g.targetUnit,
    currentValue: g.currentValue,
    deadline: g.deadline ? toDateKey(g.deadline) : null,
    status: g.status,
    createdAt: g.createdAt,
    updatedAt: g.updatedAt,
  };
}

export async function goalRoutes(app: FastifyInstance): Promise<void> {
  app.post("/goals", { preHandler: requireAuth }, async (req, reply) => {
    const body = parseBody(createGoalSchema, req.body);
    const [row] = await db
      .insert(goals)
      .values({
        id: id(),
        userId: req.auth.sub,
        type: body.type,
        name: body.name,
        targetValue: body.targetValue,
        targetUnit: body.targetUnit,
        currentValue: body.currentValue ?? null,
        deadline: body.deadline ? new Date(`${body.deadline}T00:00:00Z`) : null,
      })
      .returning();
    return reply.code(201).send({ goal: serializeGoal(row!) });
  });

  app.get("/goals", { preHandler: requireAuth }, async (req) => {
    const { status } = parseBody(listQuerySchema, req.query);
    const conditions = [eq(goals.userId, req.auth.sub)];
    if (status) conditions.push(eq(goals.status, status));
    const rows = await db
      .select()
      .from(goals)
      .where(and(...conditions))
      .orderBy(
        asc(goals.status), // active < achieved < abandoned
        desc(goals.createdAt),
      );
    return { goals: rows.map(serializeGoal) };
  });

  app.patch("/goals/:id", { preHandler: requireAuth }, async (req) => {
    const { id: goalId } = parseParams(z.object({ id: uuidSchema }), req.params);
    const body = parseBody(patchGoalSchema, req.body);

    const [existing] = await db
      .select()
      .from(goals)
      .where(and(eq(goals.id, goalId), eq(goals.userId, req.auth.sub)))
      .limit(1);
    if (!existing) throw Errors.notFound("Goal not found");

    // When the target or the manual value changes, recompute achieved from the
    // latest known value (unless the user is deliberately abandoning it).
    let status = body.status ?? existing.status;
    if (status !== "abandoned") {
      const currentValue =
        body.currentValue !== undefined ? body.currentValue : existing.currentValue;
      const targetValue = body.targetValue ?? existing.targetValue;
      const targetUnit = body.targetUnit ?? existing.targetUnit;
      const type = body.type ?? existing.type;
      if (currentValue != null && isAchieved({ type, targetUnit, targetValue }, currentValue)) {
        status = "achieved";
      }
    }

    const [row] = await db
      .update(goals)
      .set({
        ...(body.type !== undefined ? { type: body.type } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.targetValue !== undefined ? { targetValue: body.targetValue } : {}),
        ...(body.targetUnit !== undefined ? { targetUnit: body.targetUnit } : {}),
        ...(body.currentValue !== undefined ? { currentValue: body.currentValue } : {}),
        ...(body.deadline !== undefined
          ? { deadline: body.deadline ? new Date(`${body.deadline}T00:00:00Z`) : null }
          : {}),
        status,
        updatedAt: new Date(),
      })
      .where(eq(goals.id, goalId))
      .returning();
    return { goal: serializeGoal(row!) };
  });

  app.delete("/goals/:id", { preHandler: requireAuth }, async (req) => {
    const { id: goalId } = parseParams(z.object({ id: uuidSchema }), req.params);
    const deleted = await db
      .delete(goals)
      .where(and(eq(goals.id, goalId), eq(goals.userId, req.auth.sub)))
      .returning({ id: goals.id });
    if (deleted.length === 0) throw Errors.notFound("Goal not found");
    return { ok: true };
  });
}

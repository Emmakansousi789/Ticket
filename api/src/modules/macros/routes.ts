import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parseBody } from "../../lib/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import { saveMacros } from "../../services/timeline.js";

const manualMacrosSchema = z
  .object({
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    mealName: z.string().max(120).nullable().optional(),
    calories: z.number().int().min(0).max(50_000).nullable().optional(),
    proteinG: z.number().min(0).max(5_000).nullable().optional(),
    carbsG: z.number().min(0).max(5_000).nullable().optional(),
    fatG: z.number().min(0).max(5_000).nullable().optional(),
  })
  .refine(
    (b) =>
      (b.calories ?? 0) > 0 || (b.proteinG ?? 0) > 0 || (b.carbsG ?? 0) > 0 || (b.fatG ?? 0) > 0,
    { message: "Provide at least one macro value" },
  );

export async function macroRoutes(app: FastifyInstance): Promise<void> {
  app.post("/macros", { preHandler: requireAuth }, async (req, reply) => {
    const body = parseBody(manualMacrosSchema, req.body);
    const saved = await saveMacros(
      req.auth.sub,
      {
        entryType: "macros",
        entryDate: body.entryDate,
        mealName: body.mealName ?? null,
        calories: body.calories ?? null,
        proteinG: body.proteinG ?? null,
        carbsG: body.carbsG ?? null,
        fatG: body.fatG ?? null,
        notes: null,
      },
      "manual",
      1,
    );
    return reply.code(201).send(saved);
  });
}

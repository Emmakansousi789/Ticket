import type { FastifyInstance } from "fastify";
import { aliasedTable, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/client.js";
import { movements, prRecords, progressionEvents } from "../../db/schema.js";
import { parseBody } from "../../lib/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import {
  distanceUnit,
  round1,
  toDisplayDistance,
  toDisplayWeight,
  weightUnit,
} from "../../lib/units.js";

export async function prRoutes(app: FastifyInstance): Promise<void> {
  app.get("/prs", { preHandler: requireAuth }, async (req) => {
    const { limit } = parseBody(
      z.object({ limit: z.coerce.number().int().min(1).max(200).default(100) }),
      req.query,
    );
    const rows = await db
      .select({
        id: prRecords.id,
        movement: movements.canonicalName,
        metric: prRecords.metric,
        value: prRecords.value,
        achievedAt: prRecords.achievedAt,
      })
      .from(prRecords)
      .innerJoin(movements, eq(prRecords.movementId, movements.id))
      .where(eq(prRecords.userId, req.auth.sub))
      .orderBy(desc(prRecords.achievedAt))
      .limit(limit);

    // Present values in the user's preferred unit; time/reps/rounds are unchanged.
    const pref = req.auth.unitPreference;
    const prs = rows.map((r) => {
      if (r.metric === "weight") {
        return { ...r, value: round1(toDisplayWeight(r.value, pref)), unit: weightUnit(pref) };
      }
      if (r.metric === "distance") {
        return { ...r, value: round1(toDisplayDistance(r.value, pref)), unit: distanceUnit(pref) };
      }
      return { ...r, unit: null };
    });
    return { prs };
  });

  app.get("/progressions", { preHandler: requireAuth }, async (req) => {
    const { limit } = parseBody(
      z.object({ limit: z.coerce.number().int().min(1).max(200).default(100) }),
      req.query,
    );
    const fromMovement = aliasedTable(movements, "from_movement");
    const toMovement = aliasedTable(movements, "to_movement");
    const rows = await db
      .select({
        id: progressionEvents.id,
        family: progressionEvents.family,
        fromMovement: fromMovement.canonicalName,
        toMovement: toMovement.canonicalName,
        kind: progressionEvents.kind,
        detail: progressionEvents.detail,
        achievedAt: progressionEvents.achievedAt,
      })
      .from(progressionEvents)
      .leftJoin(fromMovement, eq(progressionEvents.fromMovementId, fromMovement.id))
      .innerJoin(toMovement, eq(progressionEvents.toMovementId, toMovement.id))
      .where(eq(progressionEvents.userId, req.auth.sub))
      .orderBy(desc(progressionEvents.achievedAt))
      .limit(limit);
    return { progressions: rows };
  });

  app.get("/movements", { preHandler: requireAuth }, async () => {
    const rows = await db
      .select({
        id: movements.id,
        canonicalName: movements.canonicalName,
        aliases: movements.aliases,
        category: movements.category,
        unit: movements.unit,
        progressionFamily: movements.progressionFamily,
        progressionRank: movements.progressionRank,
      })
      .from(movements)
      .orderBy(movements.canonicalName);
    return { movements: rows };
  });
}

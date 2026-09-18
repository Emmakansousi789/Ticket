import type { FastifyInstance } from "fastify";
import { and, desc, eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/client.js";
import { coachClientLinks, moderationReports, userBlocks, users } from "../../db/schema.js";
import { Errors } from "../../lib/errors.js";
import { id } from "../../lib/id.js";
import { parseBody, parseParams, uuidSchema } from "../../lib/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { REPORT_REASONS, moderateUserText } from "../../services/moderation.js";

const reportSchema = z.object({
  targetUserId: uuidSchema.optional(),
  contentType: z.enum(["profile", "timeline_entry", "coach_note", "message"]),
  contentId: z.string().trim().max(200).optional(),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(2000).optional(),
});

const targetSchema = z.object({ userId: uuidSchema });

function connectionPredicate(userId: string, otherUserId: string) {
  return or(
    and(eq(coachClientLinks.coachId, userId), eq(coachClientLinks.clientId, otherUserId)),
    and(eq(coachClientLinks.coachId, otherUserId), eq(coachClientLinks.clientId, userId)),
  );
}

async function hasActiveConnection(userId: string, otherUserId: string): Promise<boolean> {
  const [link] = await db
    .select({ id: coachClientLinks.id })
    .from(coachClientLinks)
    .where(and(eq(coachClientLinks.status, "active"), connectionPredicate(userId, otherUserId)))
    .limit(1);
  return Boolean(link);
}

export async function moderationRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    "/moderation/reports",
    { preHandler: [requireAuth, rateLimit({ windowMs: 60_000, max: 10 })] },
    async (req, reply) => {
      const body = parseBody(reportSchema, req.body);
      if (body.targetUserId === req.auth.sub) {
        throw Errors.validation("You cannot report your own account");
      }
      if (body.targetUserId && !(await hasActiveConnection(req.auth.sub, body.targetUserId))) {
        throw Errors.forbidden("You can only report content from a connected account");
      }

      const details = body.details ? moderateUserText(body.details, 2000) : null;
      const [report] = await db
        .insert(moderationReports)
        .values({
          id: id(),
          reporterId: req.auth.sub,
          targetUserId: body.targetUserId ?? null,
          contentType: body.contentType,
          contentId: body.contentId ?? null,
          reason: body.reason,
          details,
        })
        .returning({ id: moderationReports.id, status: moderationReports.status });
      return reply.code(201).send({ reportId: report!.id, status: report!.status });
    },
  );

  app.get("/moderation/blocks", { preHandler: requireAuth }, async (req) => {
    const rows = await db
      .select({
        id: userBlocks.id,
        userId: users.id,
        displayName: users.displayName,
        createdAt: userBlocks.createdAt,
      })
      .from(userBlocks)
      .innerJoin(users, eq(userBlocks.blockedId, users.id))
      .where(eq(userBlocks.blockerId, req.auth.sub))
      .orderBy(desc(userBlocks.createdAt));
    return { blocks: rows };
  });

  app.post(
    "/moderation/blocks/:userId",
    { preHandler: [requireAuth, rateLimit({ windowMs: 60_000, max: 20 })] },
    async (req, reply) => {
      const { userId } = parseParams(targetSchema, req.params);
      if (userId === req.auth.sub) throw Errors.validation("You cannot block your own account");
      if (!(await hasActiveConnection(req.auth.sub, userId))) {
        throw Errors.forbidden("You can only block a connected account");
      }

      const [target] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!target) throw Errors.notFound("Account not found");

      await db
        .insert(userBlocks)
        .values({ id: id(), blockerId: req.auth.sub, blockedId: userId })
        .onConflictDoNothing();
      // A block also ends the active connection so neither side remains
      // visible through coach/client data routes.
      await db
        .update(coachClientLinks)
        .set({ status: "revoked" })
        .where(
          and(eq(coachClientLinks.status, "active"), connectionPredicate(req.auth.sub, userId)),
        );
      return reply.code(201).send({ ok: true, blockedUserId: userId });
    },
  );

  app.delete(
    "/moderation/blocks/:userId",
    { preHandler: [requireAuth, rateLimit({ windowMs: 60_000, max: 20 })] },
    async (req) => {
      const { userId } = parseParams(targetSchema, req.params);
      await db
        .delete(userBlocks)
        .where(and(eq(userBlocks.blockerId, req.auth.sub), eq(userBlocks.blockedId, userId)));
      return { ok: true };
    },
  );
}

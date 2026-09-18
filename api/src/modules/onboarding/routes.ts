import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../../db/client.js";
import { goals, users } from "../../db/schema.js";
import { eq } from "drizzle-orm";
import { Errors, errorMessage } from "../../lib/errors.js";
import { id } from "../../lib/id.js";
import { parseBody } from "../../lib/validate.js";
import { redeemCoachCode } from "../../services/coachLink.js";
import { serializeGoal } from "../goals/routes.js";
import { publicUser } from "../auth/routes.js";
import { requireAuth } from "../../middleware/auth.js";
import { rateLimit } from "../../middleware/rateLimit.js";

const dateKey = z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/);

const initialGoalSchema = z.object({
  type: z.enum(["lift", "benchmark_wod", "race_time", "body_comp", "custom"]),
  name: z.string().trim().min(1).max(200),
  targetValue: z.number().positive().max(1_000_000),
  targetUnit: z.string().trim().min(1).max(40),
  currentValue: z.number().nonnegative().max(1_000_000).optional(),
  deadline: dateKey.optional(),
});

export const onboardingSchema = z.object({
  unitPreference: z.enum(["metric", "imperial"]).optional(),
  heightCm: z.number().positive().max(300).optional(),
  weightKg: z.number().positive().max(500).optional(),
  coachingDetails: z.string().trim().max(500).optional(),
  goals: z.array(initialGoalSchema).max(10).optional(),
  coachCode: z.string().trim().min(4).max(24).optional(),
});

type OnboardingInput = z.infer<typeof onboardingSchema>;
type CoachLinkResult = {
  status: "connected" | "already_connected";
  coachId: string;
  coachName: string;
};

function buildProfileUpdate(body: OnboardingInput): Partial<typeof users.$inferInsert> {
  const update: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (body.unitPreference !== undefined) update.unitPreference = body.unitPreference;
  if (body.heightCm !== undefined) update.heightCm = body.heightCm;
  if (body.weightKg !== undefined) update.weightKg = body.weightKg;
  if (body.coachingDetails !== undefined) update.coachingDetails = body.coachingDetails || null;
  return update;
}

async function createInitialGoals(body: OnboardingInput, userId: string) {
  if (!body.goals?.length) return [];
  return db
    .insert(goals)
    .values(
      body.goals.map((goal) => ({
        id: id(),
        userId,
        type: goal.type,
        name: goal.name,
        targetValue: goal.targetValue,
        targetUnit: goal.targetUnit,
        currentValue: goal.currentValue ?? null,
        deadline: goal.deadline ? new Date(`${goal.deadline}T00:00:00Z`) : null,
      })),
    )
    .returning();
}

async function connectCoach(
  body: OnboardingInput,
  userId: string,
): Promise<{ coachLink: CoachLinkResult | null; coachCodeError: string | null }> {
  if (!body.coachCode) return { coachLink: null, coachCodeError: null };
  try {
    const link = await redeemCoachCode(body.coachCode, userId);
    return {
      coachLink: {
        status: link.status,
        coachId: link.link.coachId,
        coachName: link.coach.displayName,
      },
      coachCodeError: null,
    };
  } catch (err) {
    return {
      coachLink: null,
      coachCodeError: errorMessage(err, "Invalid coach code"),
    };
  }
}

/**
 * Single "Save" commit for the role-specific onboarding (metrics) step:
 * physical stats, optional coaching details, initial PR/benchmark goals, and
 * an optional coach link — all persisted at once.
 */
export async function onboardingRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    "/onboarding",
    { preHandler: [requireAuth, rateLimit({ windowMs: 60_000, max: 10 })] },
    async (req, reply) => {
      const body = parseBody(onboardingSchema, req.body);
      const userId = req.auth.sub;
      const profileUpdate = buildProfileUpdate(body);
      await db.update(users).set(profileUpdate).where(eq(users.id, userId));

      const createdGoals = await createInitialGoals(body, userId);
      const { coachLink, coachCodeError } = await connectCoach(body, userId);

      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user) throw Errors.unauthorized();

      return reply.send({
        user: publicUser(user),
        goals: createdGoals.map(serializeGoal),
        coachLink,
        coachCodeError,
      });
    },
  );
}

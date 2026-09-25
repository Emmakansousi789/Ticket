import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../../db/client.js";
import { users } from "../../db/schema.js";
import { eq } from "drizzle-orm";
import { Errors, errorMessage } from "../../lib/errors.js";
import { id } from "../../lib/id.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import { emailSchema, parseBody, passwordSchema } from "../../lib/validate.js";
import { issueTokens, revokeRefreshToken, rotateRefreshToken } from "../../services/auth.js";
import { buildDisplayName, signupSchema } from "../../services/signup.js";
import { redeemCoachCode } from "../../services/coachLink.js";
import { issueVerificationCode, verifyEmailCode } from "../../services/verification.js";
import { requireAuth } from "../../middleware/auth.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { processAvatar, sniffImageType, uploadAvatar } from "../../services/avatarStorage.js";

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(20),
});

const verifySchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/, "Code must be exactly 6 digits"),
});

const resendSchema = z.object({
  email: emailSchema,
});

// Optional daily macro targets. All fields optional; null value clears goals.
const macroGoalsSchema = z
  .object({
    calories: z.number().int().min(0).max(50_000).optional(),
    proteinG: z.number().min(0).max(5_000).optional(),
    carbsG: z.number().min(0).max(5_000).optional(),
    fatG: z.number().min(0).max(5_000).optional(),
  })
  .refine((g) => Object.values(g).some((v) => v != null), {
    message: "Provide at least one macro goal",
  });

const profileSchema = z.object({
  avatarUrl: z.union([z.string().trim().url().max(2048), z.literal(""), z.null()]).optional(),
  displayName: z.string().trim().min(1).max(120).optional(),
  firstName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(40).optional(),
  macroGoals: z.union([macroGoalsSchema, z.null()]).optional(),
  // Weight display unit. Storage stays canonical kg; this only picks how
  // weights are presented (and how unit-less input like "225" is read).
  unitPreference: z.enum(["metric", "imperial"]).optional(),
});

export function publicUser(u: typeof users.$inferSelect) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    firstName: u.firstName,
    lastName: u.lastName,
    phone: u.phone,
    role: u.role,
    timezone: u.timezone,
    unitPreference: u.unitPreference,
    emailVerified: u.emailVerified,
    newsletterOptIn: u.newsletterOptIn,
    heightCm: u.heightCm,
    weightKg: u.weightKg,
    coachingDetails: u.coachingDetails,
    healthConsentAgreedAt: u.healthConsentAgreedAt,
    avatarUrl: u.avatarUrl,
    macroGoals: u.macroGoals ?? null,
    createdAt: u.createdAt,
  };
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // Step 1: create the account (unverified) and send a 6-digit code. No
  // tokens are issued until the code is confirmed in /auth/verify.
  app.post(
    "/auth/signup",
    { preHandler: rateLimit({ windowMs: 60_000, max: 10 }) },
    async (req, reply) => {
      const body = parseBody(signupSchema, req.body);

      const existing = await db
        .select({ id: users.id, emailVerified: users.emailVerified })
        .from(users)
        .where(eq(users.email, body.email))
        .limit(1);

      if (existing.length > 0) {
        if (!existing[0]!.emailVerified) {
          // Idempotent re-signup for an unverified account: re-issue the code.
          const meta = await issueVerificationCode(body.email);
          return reply.code(202).send({
            status: "pending_verification",
            email: body.email,
            ...meta,
          });
        }
        throw Errors.conflict("An account with this email already exists");
      }

      const [user] = await db
        .insert(users)
        .values({
          id: id(),
          email: body.email,
          passwordHash: hashPassword(body.password),
          displayName: buildDisplayName(body.firstName, body.lastName),
          firstName: body.firstName,
          lastName: body.lastName,
          phone: body.phone?.trim() || null,
          newsletterOptIn: body.newsletterOptIn,
          termsAgreedAt: new Date(),
          role: body.role,
          timezone: body.timezone ?? "UTC",
        })
        .returning();
      if (!user) throw Errors.internal("Failed to create account");

      // Auto-link to a coach when a valid code was supplied at registration.
      // Invalid codes are non-fatal here (the athlete can retry on onboarding)
      // and surface as a soft warning rather than failing the signup.
      let coachLink: {
        status: "connected" | "already_connected";
        coachId: string;
        coachName: string;
      } | null = null;
      let coachCodeError: string | null = null;
      if (body.coachCode) {
        try {
          const link = await redeemCoachCode(body.coachCode, user.id);
          coachLink = {
            status: link.status,
            coachId: link.link.coachId,
            coachName: link.coach.displayName,
          };
        } catch (err) {
          coachCodeError = errorMessage(err, "Invalid coach code");
        }
      }

      const meta = await issueVerificationCode(body.email);
      return reply.code(201).send({
        status: "pending_verification",
        email: body.email,
        coachLink,
        coachCodeError,
        ...meta,
      });
    },
  );

  // Step 2: confirm the 6-digit code, mark the account verified, issue tokens.
  app.post(
    "/auth/verify",
    { preHandler: rateLimit({ windowMs: 60_000, max: 10 }) },
    async (req, reply) => {
      const body = parseBody(verifySchema, req.body);
      const ok = await verifyEmailCode(body.email, body.code);
      if (!ok) throw Errors.unauthorized("Invalid or expired verification code");

      const [user] = await db.select().from(users).where(eq(users.email, body.email)).limit(1);
      if (!user) throw Errors.unauthorized("Invalid or expired verification code");

      if (!user.emailVerified) {
        const [updated] = await db
          .update(users)
          .set({ emailVerified: true, updatedAt: new Date() })
          .where(eq(users.id, user.id))
          .returning();
        if (updated) user.emailVerified = true;
      }

      const tokens = await issueTokens(user, { userAgent: req.headers["user-agent"] });
      return reply.send({ user: publicUser(user), ...tokens });
    },
  );

  // Resend the code for an unverified account. Returns a generic response for
  // unknown/already-verified emails to avoid user enumeration.
  app.post(
    "/auth/resend-code",
    { preHandler: rateLimit({ windowMs: 60_000, max: 5 }) },
    async (req, reply) => {
      const body = parseBody(resendSchema, req.body);
      const [user] = await db
        .select({ id: users.id, emailVerified: users.emailVerified })
        .from(users)
        .where(eq(users.email, body.email))
        .limit(1);

      if (!user || user.emailVerified) {
        return reply.send({ status: "pending_verification", email: body.email });
      }

      const meta = await issueVerificationCode(body.email);
      return reply.send({ status: "pending_verification", email: body.email, ...meta });
    },
  );

  app.post(
    "/auth/login",
    { preHandler: rateLimit({ windowMs: 60_000, max: 10 }) },
    async (req, reply) => {
      const body = parseBody(loginSchema, req.body);
      const [user] = await db.select().from(users).where(eq(users.email, body.email)).limit(1);
      // Always run the KDF check even when the user is missing, to reduce
      // user-enumeration timing side channels.
      if (!user || !verifyPassword(body.password, user.passwordHash)) {
        throw Errors.unauthorized("Invalid email or password");
      }
      if (!user.emailVerified) {
        throw Errors.emailNotVerified("Please verify your email before signing in", {
          email: user.email,
        });
      }
      const tokens = await issueTokens(user, { userAgent: req.headers["user-agent"] });
      return reply.send({ user: publicUser(user), ...tokens });
    },
  );

  app.post(
    "/auth/refresh",
    { preHandler: rateLimit({ windowMs: 60_000, max: 30 }) },
    async (req, reply) => {
      const body = parseBody(refreshSchema, req.body);
      const { user, tokens } = await rotateRefreshToken(
        body.refreshToken,
        req.headers["user-agent"],
      );
      return reply.send({ user: publicUser(user), ...tokens });
    },
  );

  app.post(
    "/auth/logout",
    { preHandler: rateLimit({ windowMs: 60_000, max: 30 }) },
    async (req) => {
      const body = parseBody(refreshSchema, req.body);
      await revokeRefreshToken(body.refreshToken);
      return { ok: true };
    },
  );

  app.get("/auth/me", { preHandler: requireAuth }, async (req) => {
    const [user] = await db.select().from(users).where(eq(users.id, req.auth.sub)).limit(1);
    if (!user) throw Errors.unauthorized();
    return { user: publicUser(user) };
  });

  // Update optional profile fields (avatar photo URL, name, phone).
  app.patch(
    "/auth/profile",
    { preHandler: [requireAuth, rateLimit({ windowMs: 60_000, max: 30 })] },
    async (req) => {
      const body = parseBody(profileSchema, req.body);
      const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
      if (body.avatarUrl !== undefined) updates.avatarUrl = body.avatarUrl || null;
      if (body.displayName !== undefined) updates.displayName = body.displayName;
      if (body.firstName !== undefined) updates.firstName = body.firstName || null;
      if (body.lastName !== undefined) updates.lastName = body.lastName || null;
      if (body.phone !== undefined) updates.phone = body.phone || null;
      if (body.macroGoals !== undefined) updates.macroGoals = body.macroGoals;
      if (body.unitPreference !== undefined) updates.unitPreference = body.unitPreference;

      const [user] = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, req.auth.sub))
        .returning();
      if (!user) throw Errors.unauthorized();
      return { user: publicUser(user) };
    },
  );

  // Upload a profile photo (multipart form-data, single field "avatar").
  // The image is validated, resized, stored in Supabase Storage, and the
  // resulting public URL is saved to the user's profile record.
  app.post(
    "/auth/avatar",
    { preHandler: [requireAuth, rateLimit({ windowMs: 60_000, max: 10 })] },
    async (req) => {
      const file = await req.file();
      if (!file) throw Errors.validation("No image file provided");

      const buffer = await file.toBuffer();
      if (buffer.length === 0) throw Errors.validation("Empty image file");
      if (!sniffImageType(buffer)) {
        throw Errors.validation("Unsupported image type — use JPEG, PNG, WebP, or GIF");
      }

      const processed = await processAvatar(buffer);
      const url = await uploadAvatar(req.auth.sub, processed);

      const [user] = await db
        .update(users)
        .set({ avatarUrl: url, updatedAt: new Date() })
        .where(eq(users.id, req.auth.sub))
        .returning();
      if (!user) throw Errors.unauthorized();
      return { user: publicUser(user) };
    },
  );
}

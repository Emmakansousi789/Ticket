import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/client.js";
import { AI_PROVIDERS, userAiSettings, users, verificationCodes } from "../../db/schema.js";
import { decrypt, encrypt } from "../../lib/crypto.js";
import { Errors, errorMessage } from "../../lib/errors.js";
import { parseBody } from "../../lib/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { maskKey, testKey } from "../../services/aiProvider.js";
import { deleteAvatar } from "../../services/avatarStorage.js";
import { exportToCsv, gatherUserExport } from "../../services/export.js";
import {
  normalizeNotificationPrefs,
  notificationPrefsSchema,
} from "../../services/notificationPrefs.js";
import { registerPushToken, removePushToken } from "../../services/notifications.js";
import { deleteAuthUser, signInWithPassword } from "../../services/supabaseAuth.js";

const setKeySchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  apiKey: z.string().trim().min(1).max(500),
});

const deleteAccountSchema = z.object({
  password: z.string().min(1).max(128),
});

export async function accountRoutes(app: FastifyInstance): Promise<void> {
  // Test calls hit the provider, so keep this tight to stop cost/abuse loops.
  const aiKeyLimit = rateLimit({ windowMs: 60_000, max: 10 });

  app.get("/account/ai-key", { preHandler: [requireAuth, aiKeyLimit] }, async (req) => {
    const [row] = await db
      .select({
        provider: userAiSettings.aiProvider,
        encrypted: userAiSettings.aiApiKeyEncrypted,
      })
      .from(userAiSettings)
      .where(eq(userAiSettings.userId, req.auth.sub))
      .limit(1);

    if (!row) {
      return { provider: null, maskedKey: null, hasKey: false };
    }
    // Decrypted only in-memory to compute the mask; the raw key never leaves
    // the server and is never included in this response.
    return {
      provider: row.provider,
      maskedKey: maskKey(decrypt(row.encrypted)),
      hasKey: true,
    };
  });

  app.post("/account/ai-key", { preHandler: [requireAuth, aiKeyLimit] }, async (req, reply) => {
    const body = parseBody(setKeySchema, req.body);

    // Verify the key works with a minimal 1-token call before storing it.
    await testKey(body.provider, body.apiKey);

    const encrypted = encrypt(body.apiKey);
    const now = new Date();
    await db
      .insert(userAiSettings)
      .values({
        userId: req.auth.sub,
        aiProvider: body.provider,
        aiApiKeyEncrypted: encrypted,
        aiKeyAddedAt: now,
        aiKeyLastVerifiedAt: now,
      })
      .onConflictDoUpdate({
        target: userAiSettings.userId,
        set: {
          aiProvider: body.provider,
          aiApiKeyEncrypted: encrypted,
          aiKeyLastVerifiedAt: now,
        },
      });

    return reply.code(201).send({
      provider: body.provider,
      maskedKey: maskKey(body.apiKey),
      verified: true,
    });
  });

  app.delete("/account/ai-key", { preHandler: [requireAuth, aiKeyLimit] }, async (req) => {
    await db.delete(userAiSettings).where(eq(userAiSettings.userId, req.auth.sub));
    return { ok: true };
  });

  // ── Account deletion & data portability (App Store / Play compliance) ──
  const exportLimit = rateLimit({ windowMs: 60_000, max: 5 });
  const deleteLimit = rateLimit({ windowMs: 60_000, max: 5 });

  app.get("/account/export", { preHandler: [requireAuth, exportLimit] }, async (req, reply) => {
    const data = await gatherUserExport(req.auth.sub);
    reply.header("Content-Disposition", 'attachment; filename="ticket-export.json"');
    return reply.send(data);
  });

  app.get("/account/export.csv", { preHandler: [requireAuth, exportLimit] }, async (req, reply) => {
    const data = await gatherUserExport(req.auth.sub);
    reply.type("text/csv");
    reply.header("Content-Disposition", 'attachment; filename="ticket-export.csv"');
    return reply.send(exportToCsv(data));
  });

  app.patch("/account/health-consent", { preHandler: [requireAuth, aiKeyLimit] }, async (req) => {
    const now = new Date();
    await db
      .update(users)
      .set({ healthConsentAgreedAt: now, updatedAt: now })
      .where(eq(users.id, req.auth.sub));
    return { ok: true, healthConsentAgreedAt: now.toISOString() };
  });

  // ── Notification preferences (the single place proactive pings are controlled) ──
  app.get("/account/notification-prefs", { preHandler: requireAuth }, async (req) => {
    const [row] = await db
      .select({ notificationPrefs: users.notificationPrefs })
      .from(users)
      .where(eq(users.id, req.auth.sub))
      .limit(1);
    return { prefs: normalizeNotificationPrefs(row?.notificationPrefs) };
  });

  app.patch("/account/notification-prefs", { preHandler: requireAuth }, async (req) => {
    const body = parseBody(notificationPrefsSchema, req.body);
    // Merge onto the stored prefs so a partial patch never resets other fields.
    const [row] = await db
      .select({ notificationPrefs: users.notificationPrefs })
      .from(users)
      .where(eq(users.id, req.auth.sub))
      .limit(1);
    const merged = normalizeNotificationPrefs({
      ...normalizeNotificationPrefs(row?.notificationPrefs),
      ...body,
    });
    await db
      .update(users)
      .set({ notificationPrefs: merged, updatedAt: new Date() })
      .where(eq(users.id, req.auth.sub));
    return { prefs: merged };
  });

  // ── Push token registration (Expo Push) ──
  const pushTokenSchema = z.object({ token: z.string().trim().min(10).max(200) });

  app.post("/account/push-token", { preHandler: requireAuth }, async (req, reply) => {
    const { token } = parseBody(pushTokenSchema, req.body);
    try {
      await registerPushToken(req.auth.sub, token);
    } catch (err) {
      return reply.code(400).send({
        error: "VALIDATION",
        message: errorMessage(err, "Invalid token"),
      });
    }
    return { ok: true };
  });

  app.delete("/account/push-token", { preHandler: requireAuth }, async (req) => {
    const { token } = parseBody(pushTokenSchema, req.body);
    await removePushToken(req.auth.sub, token);
    return { ok: true };
  });

  // Immediately wipe the account and every associated record. Cascading FKs
  // erase timeline, workouts, macros, PRs, goals, wearable connections, coach
  // links/notes, and AI settings. Password re-entry guards accidental deletes.
  app.delete("/account", { preHandler: [requireAuth, deleteLimit] }, async (req, reply) => {
    const body = parseBody(deleteAccountSchema, req.body);
    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        authUserId: users.authUserId,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .where(eq(users.id, req.auth.sub))
      .limit(1);
    if (!user) throw Errors.unauthorized();
    // Confirm the password against Supabase, which now owns credentials. The
    // local password_hash column is legacy and may be NULL for any account
    // created after the migration, so it cannot be the check here.
    if (!user.authUserId) throw Errors.internal("This account is not linked to Supabase Auth");
    const session = await signInWithPassword(user.email, body.password);
    if (!session) throw Errors.unauthorized("Incorrect password");
    // Remove externally stored profile PII before deleting the database row.
    // If storage is configured incorrectly, fail clearly instead of reporting
    // success while leaving the avatar object behind.
    await deleteAvatar(user.id, user.avatarUrl);

    // Verification codes are keyed by email (not user id) — clear them so a
    // re-signup with the same address starts fresh.
    await db.delete(verificationCodes).where(eq(verificationCodes.email, user.email));
    // Revoke and delete the Supabase identity too. Without this the person
    // could sign straight back in and land on an orphaned auth user with no
    // profile, which resolveLocalUser then rejects — an account that can
    // neither be used nor cleanly re-created.
    await deleteAuthUser(user.authUserId).catch(() => {});
    await db.delete(users).where(eq(users.id, user.id));
    return reply.send({ ok: true });
  });
}

import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { env, isProd } from "./config/env.js";
import { authContext } from "./db/authContext.js";
import { ApiError, Errors } from "./lib/errors.js";
import { rateLimit } from "./middleware/rateLimit.js";
import { AiUpstreamError } from "./services/aiProvider.js";
import { accountRoutes } from "./modules/account/routes.js";
import { aiRoutes } from "./modules/ai/routes.js";
import { authRoutes } from "./modules/auth/routes.js";
import { coachRoutes } from "./modules/coach/routes.js";
import { goalRoutes } from "./modules/goals/routes.js";
import { legalRoutes } from "./modules/legal/routes.js";
import { macroRoutes } from "./modules/macros/routes.js";
import { moderationRoutes } from "./modules/moderation/routes.js";
import { onboardingRoutes } from "./modules/onboarding/routes.js";
import { prRoutes } from "./modules/prs/routes.js";
import { statsRoutes } from "./modules/stats/routes.js";
import { timelineRoutes } from "./modules/timeline/routes.js";
import { wearableRoutes } from "./modules/wearables/routes.js";
import { workoutRoutes } from "./modules/workouts/routes.js";

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: isProd() ? true : { transport: undefined, level: "info" },
    bodyLimit: 25 * 1024 * 1024, // accommodates base64 image/audio uploads
    trustProxy: true,
  });

  const origins = env.CORS_ORIGINS === "*" ? true : env.CORS_ORIGINS.split(",");
  await app.register(cors, { origin: origins });

  // Multipart uploads (profile avatar photos). Enforce a hard per-file cap so
  // oversized uploads are rejected before they reach storage.
  await app.register(multipart, {
    limits: { fileSize: env.AVATAR_MAX_BYTES, files: 1 },
  });

  // Establish a per-request AsyncLocalStorage context; the auth middleware
  // upgrades it with the verified user id, and the DB pool stamps it onto
  // each connection for Row-Level Security.
  app.addHook("onRequest", (_request, _reply, done) => {
    authContext.run({ userId: null }, () => done());
  });

  // Global per-IP ceiling across every route (including auth + AI), so no
  // endpoint is left without a DoS/brute-force guardrail. Finer per-user and
  // per-route limits are layered on top in the individual route modules.
  app.addHook(
    "onRequest",
    rateLimit({
      windowMs: 60_000,
      max: env.GLOBAL_RATE_LIMIT_PER_MIN,
    }),
  );

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ApiError) {
      return reply.code(err.status).send(err.toJSON());
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: { code: "VALIDATION", message: "Invalid request", details: err.flatten() },
      });
    }
    if (err instanceof AiUpstreamError) {
      return reply.code(502).send(
        Errors.provider("The AI service is temporarily unavailable", {
          status: err.status,
        }).toJSON(),
      );
    }
    // @fastify/multipart throws this when a file exceeds the configured cap.
    if ((err as { code?: string }).code === "FST_REQ_FILE_TOO_LARGE") {
      return reply.code(413).send(Errors.tooLarge("Avatar image is too large").toJSON());
    }
    req.log.error(err);
    return reply.code(500).send({
      error: { code: "INTERNAL", message: "Internal server error" },
    });
  });

  app.setNotFoundHandler((_req, reply) => {
    return reply.code(404).send({
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
  });

  app.get("/health", async () => ({ ok: true, service: "ticket-api" }));

  await app.register(authRoutes);
  await app.register(accountRoutes);
  await app.register(aiRoutes);
  await app.register(timelineRoutes);
  await app.register(workoutRoutes);
  await app.register(macroRoutes);
  await app.register(moderationRoutes);
  await app.register(prRoutes);
  await app.register(statsRoutes);
  await app.register(wearableRoutes);
  await app.register(coachRoutes);
  await app.register(goalRoutes);
  await app.register(onboardingRoutes);
  await app.register(legalRoutes);

  return app;
}

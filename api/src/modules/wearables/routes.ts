import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/client.js";
import { wearableConnections } from "../../db/schema.js";
import { Errors, errorMessage } from "../../lib/errors.js";
import { id } from "../../lib/id.js";
import { encryptSecret } from "../../lib/secretBox.js";
import { parseBody } from "../../lib/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import {
  providerFor,
  syncConnection,
  writeWearableEntries,
} from "../../services/wearables/sync.js";

const providerParam = z.enum(["whoop", "garmin", "apple_health", "google_health_connect"]);

// Device-side providers (Apple HealthKit / Android Health Connect) share one
// sample shape: they are read on-device and POSTed to the API — no OAuth token.
const deviceSampleSchema = z.object({
  type: z.enum([
    "sleep",
    "workout",
    "heart_rate",
    "hrv",
    "resting_heart_rate",
    "active_energy",
    "steps",
  ]),
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  externalId: z.string().min(1).max(200),
  data: z.record(z.unknown()),
});

const ingestSchema = z.object({
  samples: z.array(deviceSampleSchema).min(1).max(500),
});

const DEVICE_ENTRY_TYPE: Record<z.infer<typeof deviceSampleSchema>["type"], "sleep" | "activity"> =
  {
    sleep: "sleep",
    workout: "activity",
    heart_rate: "activity",
    hrv: "activity",
    resting_heart_rate: "activity",
    active_energy: "activity",
    steps: "activity",
  };

function registerDeviceIngest(
  app: FastifyInstance,
  opts: {
    path: string;
    source: "apple_health" | "google_health_connect";
    idPrefix: string;
  },
): void {
  app.post(
    opts.path,
    { preHandler: [requireAuth, rateLimit({ windowMs: 60_000, max: 30 })] },
    async (req, reply) => {
      const body = parseBody(ingestSchema, req.body);
      const entries = body.samples.map((s) => ({
        entryType: DEVICE_ENTRY_TYPE[s.type],
        entryDate: s.entryDate,
        externalId: `${opts.idPrefix}-${s.type}-${s.externalId}`,
        data: { ...s.data, metric: s.type },
      }));
      const written = await writeWearableEntries(req.auth.sub, opts.source, entries);
      return reply.code(201).send({ written });
    },
  );
}

function deepLink(provider: string, status: string, message?: string): string {
  const msg = message ? `&message=${encodeURIComponent(message)}` : "";
  return `ticket://wearable/connected?provider=${provider}&status=${status}${msg}`;
}

export async function wearableRoutes(app: FastifyInstance): Promise<void> {
  app.get("/wearables", { preHandler: requireAuth }, async (req) => {
    const rows = await db
      .select({
        id: wearableConnections.id,
        provider: wearableConnections.provider,
        status: wearableConnections.status,
        externalUserId: wearableConnections.externalUserId,
        lastSyncedAt: wearableConnections.lastSyncedAt,
        createdAt: wearableConnections.createdAt,
      })
      .from(wearableConnections)
      .where(eq(wearableConnections.userId, req.auth.sub));
    return { connections: rows };
  });

  app.post(
    "/wearables/:provider/connect",
    { preHandler: [requireAuth, rateLimit({ windowMs: 60_000, max: 10 })] },
    async (req, reply) => {
      const provider = providerParam.parse((req.params as { provider: string }).provider);

      if (provider === "apple_health" || provider === "google_health_connect") {
        // HealthKit / Health Connect are consent-on-device; this row records
        // that the user opted in. Data is pushed via the /ingest endpoints.
        await db
          .insert(wearableConnections)
          .values({
            id: id(),
            userId: req.auth.sub,
            provider,
            status: "active",
            scopes: [],
          })
          .onConflictDoNothing({
            target: [wearableConnections.userId, wearableConnections.provider],
          });
        return reply.send({ provider, status: "active", authUrl: null });
      }

      const url = await providerFor(provider).beginAuth(req.auth.sub);
      return reply.send({ provider, authUrl: url });
    },
  );

  // OAuth callback. Redirects back into the app via deep link.
  app.get("/wearables/:provider/callback", async (req, reply) => {
    const provider = providerParam.parse((req.params as { provider: string }).provider);
    if (provider === "apple_health" || provider === "google_health_connect") {
      return reply.redirect(deepLink(provider, "ok"));
    }
    try {
      const query = req.query as Record<string, string>;
      const { token, userId } = await providerFor(provider).handleCallback(query);

      const existing = await db
        .select()
        .from(wearableConnections)
        .where(
          and(eq(wearableConnections.userId, userId), eq(wearableConnections.provider, provider)),
        )
        .limit(1);

      const values = {
        accessTokenEnc: encryptSecret(token.accessToken),
        refreshTokenEnc: token.refreshToken ? encryptSecret(token.refreshToken) : null,
        accessTokenExpiresAt: token.expiresAt ?? null,
        scopes: token.scopes ?? [],
        externalUserId: token.externalUserId ?? null,
        status: "active",
      };

      if (existing[0]) {
        await db
          .update(wearableConnections)
          .set(values)
          .where(eq(wearableConnections.id, existing[0].id));
      } else {
        await db.insert(wearableConnections).values({
          id: id(),
          userId,
          provider,
          ...values,
        });
      }
      return reply.redirect(deepLink(provider, "ok"));
    } catch (err) {
      const message = errorMessage(err, "unknown error");
      return reply.redirect(deepLink(provider, "error", message));
    }
  });

  app.post("/wearables/:provider/disconnect", { preHandler: requireAuth }, async (req) => {
    const provider = providerParam.parse((req.params as { provider: string }).provider);
    await db
      .delete(wearableConnections)
      .where(
        and(
          eq(wearableConnections.userId, req.auth.sub),
          eq(wearableConnections.provider, provider),
        ),
      );
    return { ok: true };
  });

  app.post("/wearables/sync", { preHandler: requireAuth }, async (req) => {
    const rows = await db
      .select()
      .from(wearableConnections)
      .where(
        and(eq(wearableConnections.userId, req.auth.sub), eq(wearableConnections.status, "active")),
      );
    let written = 0;
    for (const c of rows) {
      if (c.provider === "apple_health" || c.provider === "google_health_connect") continue;
      written += await syncConnection(c.id);
    }
    return { synced: written };
  });

  registerDeviceIngest(app, {
    path: "/wearables/apple-health/ingest",
    source: "apple_health",
    idPrefix: "apple",
  });

  registerDeviceIngest(app, {
    path: "/wearables/google-health-connect/ingest",
    source: "google_health_connect",
    idPrefix: "ghc",
  });
}

import { and, eq } from "drizzle-orm";
import { db } from "../../db/client.js";
import { timelineEntries, wearableConnections, type WearableConnection } from "../../db/schema.js";
import { Errors } from "../../lib/errors.js";
import { id } from "../../lib/id.js";
import { decryptSecret, encryptSecret } from "../../lib/secretBox.js";
import { serializeHealthPayload } from "../timeline.js";
import { garmin } from "./garmin.js";
import { whoop, TokenExpiredError } from "./whoop.js";
import type { OAuthToken, OAuthWearableProvider, WearableEntry } from "./types.js";

const providers: Record<"whoop" | "garmin", OAuthWearableProvider> = {
  whoop,
  garmin,
};

export function providerFor(name: "whoop" | "garmin"): OAuthWearableProvider {
  return providers[name];
}

function decryptToken(connection: WearableConnection): OAuthToken {
  if (!connection.accessTokenEnc) throw Errors.provider("Connection has no access token");
  return {
    accessToken: decryptSecret(connection.accessTokenEnc),
    refreshToken: connection.refreshTokenEnc
      ? decryptSecret(connection.refreshTokenEnc)
      : undefined,
    expiresAt: connection.accessTokenExpiresAt ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// Token refresh with single-flight locking (one refresh per connection)
// ---------------------------------------------------------------------------

const refreshLocks = new Map<string, Promise<OAuthToken>>();

async function withRefreshLock(
  connection: WearableConnection,
  provider: OAuthWearableProvider,
  fn: () => Promise<OAuthToken>,
): Promise<OAuthToken> {
  const existing = refreshLocks.get(connection.id);
  if (existing) return existing;
  const p = fn().finally(() => refreshLocks.delete(connection.id));
  refreshLocks.set(connection.id, p);
  return p;
}

async function refreshAndPersist(
  connection: WearableConnection,
  provider: OAuthWearableProvider,
): Promise<OAuthToken> {
  return withRefreshLock(connection, provider, async () => {
    const token = decryptToken(connection);
    if (!token.refreshToken) throw Errors.provider("Connection has no refresh token");
    const fresh = await provider.refresh(token.refreshToken);
    await db
      .update(wearableConnections)
      .set({
        accessTokenEnc: encryptSecret(fresh.accessToken),
        refreshTokenEnc: fresh.refreshToken ? encryptSecret(fresh.refreshToken) : undefined,
        accessTokenExpiresAt: fresh.expiresAt ?? null,
        status: "active",
      })
      .where(eq(wearableConnections.id, connection.id));
    return fresh;
  });
}

// ---------------------------------------------------------------------------
// Entry persistence (deduped by the (user, source, external_id) index)
// ---------------------------------------------------------------------------

export async function writeWearableEntries(
  userId: string,
  source: WearableEntrySource,
  entries: WearableEntry[],
): Promise<number> {
  let written = 0;
  for (const e of entries) {
    const result = await db
      .insert(timelineEntries)
      .values({
        id: id(),
        userId,
        entryType: e.entryType,
        source,
        entryDate: new Date(`${e.entryDate}T00:00:00Z`),
        payload: serializeHealthPayload(e.data),
        providerExternalId: e.externalId,
      })
      .onConflictDoNothing({
        target: [
          timelineEntries.userId,
          timelineEntries.source,
          timelineEntries.providerExternalId,
        ],
      });
    written += result.rowCount ?? 0;
  }
  return written;
}

export type WearableEntrySource = "whoop" | "garmin" | "apple_health" | "google_health_connect";

// ---------------------------------------------------------------------------
// Connection-level sync
// ---------------------------------------------------------------------------

const syncLocks = new Map<string, Promise<number>>();

export async function syncConnection(connectionId: string): Promise<number> {
  const existing = syncLocks.get(connectionId);
  if (existing) return existing;

  const p = runSync(connectionId).finally(() => syncLocks.delete(connectionId));
  syncLocks.set(connectionId, p);
  return p;
}

async function runSync(connectionId: string): Promise<number> {
  const [connection] = await db
    .select()
    .from(wearableConnections)
    .where(eq(wearableConnections.id, connectionId))
    .limit(1);
  if (!connection) throw Errors.notFound("Connection not found");
  if (connection.provider === "apple_health" || connection.provider === "google_health_connect") {
    return 0; // device-side only
  }

  const provider = providerFor(connection.provider);

  let token = decryptToken(connection);
  const needsRefresh = token.expiresAt && token.expiresAt.getTime() < Date.now() + 60_000;
  // Re-fetch from 1h before the last sync so late-arriving records aren't missed.
  const since = connection.lastSyncedAt
    ? new Date(connection.lastSyncedAt.getTime() - 60 * 60_000)
    : undefined;

  try {
    if (needsRefresh) token = await refreshAndPersist(connection, provider);
    const batch = await provider.fetchSince(token, since, connection.lastSyncCursor ?? undefined);
    const written = await writeWearableEntries(
      connection.userId,
      connection.provider as WearableEntrySource,
      batch.entries,
    );
    await db
      .update(wearableConnections)
      .set({
        lastSyncedAt: new Date(),
        lastSyncCursor: batch.cursor ?? connection.lastSyncCursor,
        status: "active",
      })
      .where(eq(wearableConnections.id, connection.id));
    return written;
  } catch (err) {
    if (err instanceof TokenExpiredError) {
      const fresh = await refreshAndPersist(connection, provider);
      const batch = await provider.fetchSince(fresh, since, connection.lastSyncCursor ?? undefined);
      const written = await writeWearableEntries(
        connection.userId,
        connection.provider as WearableEntrySource,
        batch.entries,
      );
      await db
        .update(wearableConnections)
        .set({
          lastSyncedAt: new Date(),
          lastSyncCursor: batch.cursor ?? connection.lastSyncCursor,
        })
        .where(eq(wearableConnections.id, connection.id));
      return written;
    }
    // Mark the connection degraded so the user can re-authenticate.
    await db
      .update(wearableConnections)
      .set({ status: "error" })
      .where(eq(wearableConnections.id, connection.id));
    throw err;
  }
}

/** Sync every connection (used by the cron entry point). */
export async function syncAllConnections(): Promise<{ synced: number; failed: number }> {
  const connections = await db
    .select()
    .from(wearableConnections)
    .where(and(eq(wearableConnections.status, "active")));
  let synced = 0;
  let failed = 0;
  await Promise.all(
    connections.map(async (c) => {
      try {
        await syncConnection(c.id);
        synced++;
      } catch {
        failed++;
      }
    }),
  );
  return { synced, failed };
}

import { buildApp } from "../src/app.js";
import { pool } from "../src/db/client.js";
import { seedMovements } from "../src/services/movements.js";

/**
 * Vercel serverless entry point for the Ticket API (mounted at /api, with a
 * rewrite sending /api/* here — see vercel.json).
 *
 * One app instance is cached per lambda and reused across warm invocations —
 * Fastify route registration is the expensive part, and Supabase sessions and
 * DB sockets benefit from reuse. Cold starts re-run only seedMovements, which
 * is idempotent (seed-or-skip on its unique key).
 *
 * Serverless quirks handled here, deliberately:
 *  - The rewrite passes the FULL original URL (/api/auth/login), while this
 *    function is mounted at /api and Fastify registered /auth/*, so the /api
 *    prefix is stripped before the request is emitted into the server.
 *  - The in-memory rate limiter is per lambda instance; Vercel may run several
 *    concurrently, so limits are approximate. Acceptable for beta; swap in a
 *    Redis-backed store for hard limits.
 *  - NODE_ENV=production on Vercel means api/.env is NOT loaded — every secret
 *    must come from `vercel env`.
 *  - The DB must be the SESSION pooler (port 5432). The transaction pooler
 *    (6543) drops set_config('app.current_user_id', ...) between transactions
 *    and would silently disable RLS tenant isolation.
 */
type AnyReq = { url?: string };
type NodeServerLike = { emit(event: string, req: unknown, res: unknown): boolean };

let readyPromise: Promise<Awaited<ReturnType<typeof buildApp>>> | null = null;

async function getReadyApp(): Promise<Awaited<ReturnType<typeof buildApp>>> {
  if (!readyPromise) {
    readyPromise = (async () => {
      await seedMovements();
      const app = await buildApp();
      await app.ready();
      return app;
    })();
  }
  return readyPromise;
}

export default async function handler(req: AnyReq, res: unknown): Promise<void> {
  const app = await getReadyApp();
  const original = req.url ?? "/";
  req.url = original.startsWith("/api/") ? original.slice(4) : original === "/api" ? "/" : original;
  (app.server as NodeServerLike | undefined)?.emit("request", req, res);
}

export const config = {
  api: { bodyParser: false },
  maxDuration: 60,
};

// Let the pool drain when this instance is frozen/recycled so the Supabase
// Nano plan's connection count stays predictable.
process.on("beforeExit", () => {
  void pool.end().catch(() => {});
});

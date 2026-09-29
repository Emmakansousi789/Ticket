import type { FastifyReply, FastifyRequest, HookHandlerDoneFunction } from "fastify";
import { Errors } from "../lib/errors.js";

/**
 * Fixed/sliding-window in-memory rate limiter. Single-instance by design; the
 * store is isolated per limiter (not shared) so a global IP ceiling and a
 * tighter per-route limit never fight over the same bucket, and a Redis-backed
 * implementation can be swapped in for horizontal scaling without touching
 * call sites.
 *
 * Every limiter enforces TWO dimensions per request:
 *   1. an IP bucket (always — blocks flooding/brute-force from one address), and
 *   2. a per-user bucket (when the request is authenticated) so one account
 *      can't drain tokens even if it rotates IPs.
 * Either bucket exceeding its limit rejects the request.
 *
 * Returns a Fastify preHandler hook: it MUST call `done` (or return a promise)
 * — a synchronous hook that just returns would stall the request lifecycle.
 */

type Bucket = { count: number; windowStart: number };

function createStore(): Map<string, Bucket> {
  const store = new Map<string, Bucket>();
  // Opportunistic cleanup so the map doesn't grow unbounded.
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of store) {
      if (now - bucket.windowStart > 5 * 60_000) store.delete(key);
    }
  }, 60_000);
  timer.unref();
  return store;
}

/** Resolve the effective client IP (trustProxy is on, so req.ip honors X-Forwarded-For). */
export function clientIp(req: FastifyRequest): string {
  // On Vercel, `X-Forwarded-For` is `client, ..., vercel-edge`, and the client
  // controls every hop BEFORE the edge — the leftmost value the old code read
  // was attacker-choosable, so one header flip evaded every per-IP bucket.
  // Vercel's edge appends the real connecting address as the LAST hop (and
  // strips untrusted inbound entries), so the last value is the only
  // trustworthy one. req.ip is kept as the fallback for non-proxied runs.
  const fwd = req.headers["x-forwarded-for"];
  const entries =
    typeof fwd === "string"
      ? fwd
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  if (entries.length > 0) return entries[entries.length - 1]!;
  return req.ip ?? "unknown";
}

export type RateLimitOptions = {
  windowMs: number;
  max: number;
  keyFn?: (req: FastifyRequest) => string;
};

export function rateLimit(opts: RateLimitOptions) {
  const store = createStore();

  const take = (key: string, now: number): number => {
    const current = store.get(key);
    if (!current || now - current.windowStart >= opts.windowMs) {
      store.set(key, { count: 1, windowStart: now });
      return 0;
    }
    current.count += 1;
    return current.count > opts.max
      ? Math.ceil((current.windowStart + opts.windowMs - now) / 1000)
      : 0;
  };

  return (req: FastifyRequest, reply: FastifyReply, done: HookHandlerDoneFunction): void => {
    const now = Date.now();
    const keys: string[] = [`ip:${clientIp(req)}`];
    if (req.auth?.sub) keys.push(`user:${req.auth.sub}`);
    const custom = opts.keyFn?.(req);
    if (custom) keys.push(`custom:${custom}`);

    let retryAfter = 0;
    for (const key of keys) {
      const backoff = take(key, now);
      if (backoff > retryAfter) retryAfter = backoff;
    }

    if (retryAfter > 0) {
      reply.header("Retry-After", String(retryAfter));
      done(Errors.rateLimited());
      return;
    }
    done();
  };
}

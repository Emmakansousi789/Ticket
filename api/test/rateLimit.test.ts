import assert from "node:assert/strict";
import { test } from "node:test";
import type { FastifyReply, FastifyRequest } from "fastify";
import { clientIp, rateLimit } from "../src/middleware/rateLimit.js";
import { ApiError } from "../src/lib/errors.js";

function req(headers: Record<string, string>, ip = "10.0.0.1"): FastifyRequest {
  return { headers, ip } as unknown as FastifyRequest;
}

test("clientIp trusts the LAST X-Forwarded-For hop — Vercel's edge appends the real client", () => {
  // The leftmost value is attacker-controlled; the last hop is the edge's
  // record of the connecting address.
  assert.equal(
    clientIp(req({ "x-forwarded-for": "1.2.3.4, 5.6.7.8, 104.18.0.1" })),
    "104.18.0.1",
  );
});

test("clientIp falls back to req.ip when the header is absent", () => {
  assert.equal(clientIp(req({}, "203.0.113.9")), "203.0.113.9");
});

test("clientIp skips empty entries and trims whitespace", () => {
  assert.equal(clientIp(req({ "x-forwarded-for": "  , 9.9.9.9 " })), "9.9.9.9");
});

test("rateLimit allows up to max, then blocks with 429 for the rest of the window", () => {
  const middleware = rateLimit({ windowMs: 60_000, max: 2 });
  const reply = { header: () => {} } as unknown as FastifyReply;

  const call = () =>
    new Promise<{ err: unknown }>((resolve) => {
      middleware(req({ "x-forwarded-for": "198.51.100.7" }), reply, (err) =>
        resolve({ err }),
      );
    });

  void call().then(async (first) => {
    assert.equal(first.err, undefined);
    const second = await call();
    assert.equal(second.err, undefined);
    const third = await call();
    assert.ok(third.err instanceof ApiError);
    assert.equal((third.err as ApiError).status, 429);
  });
});

test("rateLimit gives different IPs independent buckets", () => {
  const middleware = rateLimit({ windowMs: 60_000, max: 1 });
  const reply = { header: () => {} } as unknown as FastifyReply;

  const call = (ip: string) =>
    new Promise<{ err: unknown }>((resolve) => {
      middleware(req({ "x-forwarded-for": ip }), reply, (err) => resolve({ err }));
    });

  void call("203.0.113.1").then(async (a) => {
    assert.equal(a.err, undefined);
    // A different IP is not affected by the first IP's exhausted bucket —
    // this is the property the spoofable leftmost-hop bug broke.
    const b = await call("203.0.113.2");
    assert.equal(b.err, undefined);
  });
});

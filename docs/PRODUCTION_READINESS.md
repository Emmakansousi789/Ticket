# Production readiness — code-level audit

Audit date: 2026-09-25. Scope: the parts of the launch checklist that can be
verified by reading the code, without production access, credentials, or a
device. Infrastructure concerns (backups, uptime monitoring, an error-reporting
vendor) are **not** covered here — they need an account and a running
deployment, so they stay open in `TODO.md`.

Everything below was checked against the code as of this date. File references
are the ones to trust if a finding looks stale later.

## Summary

| Area                            | Verdict     | Owner action needed              |
| ------------------------------- | ----------- | -------------------------------- |
| Secret hygiene                  | Pass        | None                             |
| Secret strength enforcement     | Pass        | None                             |
| Error handling / response shape | Pass        | None                             |
| Error _reporting_ (to a human)  | Gap         | Pick a service + account         |
| Global rate limiting            | Pass        | None                             |
| Rate-limit IP spoofing          | **Risk**    | Confirm your proxy topology      |
| Rate-limit scaling              | Known limit | Only if you scale horizontally   |
| CORS                            | **Risk**    | Set `CORS_ORIGINS` in production |

## Secret management — pass

- `api/.env` is gitignored; the only tracked env files are `api/.env.example`
  and `mobile/ios/.xcode.env` (a stock React Native template that only sets
  `NODE_BINARY`, no secrets).
- A scan of tracked source for `sk_live` / `AIza…` / `ghp_…` / Slack tokens /
  PEM private-key headers found nothing.
- `api/src/config/env.ts` requires `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, and
  `ENCRYPTION_KEY` at a minimum of 32 characters, with **no defaults**. That is
  the important property: a production deploy that forgets one fails to boot
  rather than silently running on a weak or shared secret.
- `ENCRYPTION_KEY` ships empty in `.env.example`, so it must be filled in
  deliberately rather than inherited.

## Error handling — pass

`api/src/app.ts` sets a single `setErrorHandler` that maps `ApiError`,
`ZodError`, and `AiUpstreamError` to stable response shapes, so internal errors
do not leak stack traces to clients. Fastify's logger is enabled in production
and `server.ts` handles `SIGINT`/`SIGTERM` for a graceful shutdown that closes
the app and the pool.

The gap is _reporting_: errors are logged to stdout, so if the process runs in a
container or PaaS without log shipping, a 500 can be invisible. That needs a
vendor decision (Sentry or similar) and an account, so it stays open.

## Rate limiting — mostly pass, one real risk

There is a global per-IP ceiling on **every** route (`GLOBAL_RATE_LIMIT_PER_MIN`,
default 240/min) plus tighter per-route limits, and each limiter enforces both
an IP bucket and a per-user bucket, so rotating IPs does not help an attacker
drain an account's quota. The limiter also returns `Retry-After`, and its store
self-cleans so it cannot grow unbounded. This is a better posture than most
launch-stage APIs.

**Risk — the IP is taken from a client-controlled header.** `clientIp()` in
`api/src/middleware/rateLimit.ts` reads `X-Forwarded-For` directly and uses its
first value, and the app is created with `trustProxy: true`. If the API is
reachable without a trusted proxy in front of it, a caller can send an arbitrary
`X-Forwarded-For` on every request and get a fresh rate-limit bucket each time,
making the per-IP ceiling ineffective.

This is correct behaviour _if_ a proxy that overwrites the header sits in front
of the app, and a hole if nothing does. It cannot be decided from the code
alone, so confirm the deployment topology:

- Behind Cloudflare / a load balancer / Fly / Railway that rewrites
  `X-Forwarded-For` → current behaviour is fine.
- Directly exposed to the internet → the header must be ignored unless the
  request came from a known proxy. Tighten `clientIp()` to use `req.ip` only,
  or pin `trustProxy` to your proxy's address.

**Known limit:** the store is in-memory and per-process, so limits are enforced
per instance. Fine for a single instance; if you scale horizontally, swap in
Redis (the module is deliberately isolated for that).

## CORS — risk, and it is the cheapest thing to fix

`CORS_ORIGINS` defaults to `"*"`, and `app.ts` turns that into
`origin: true`, which reflects the caller's `Origin` back to it. Combined with
an API that authenticates with bearer tokens, that means **any website a user
visits can issue cross-origin requests to your API** and read the responses.

Ticket is a native app: React Native does not send an `Origin` header, so CORS
is not load-bearing for the real clients at all. The safe production value is
therefore an empty allow-list rather than `*`.

Do this in the production environment before launch:

```env
NODE_ENV=production
CORS_ORIGINS=https://your-admin-or-support-host.example   # not *
```

Leaving it as `*` is not fatal for a native-only app, but it is free to close
and it is the kind of default that becomes a finding later.

## One more production-only footgun

`EMAIL_PROVIDER` defaults to `console`, which prints verification codes to the
server log instead of emailing them. In production that means signup codes are
generated and never delivered. Set `EMAIL_PROVIDER=resend` together with
`RESEND_API_KEY` and `EMAIL_FROM` when you activate real email — see
[EMAIL_SETUP.md](EMAIL_SETUP.md).

## What is deliberately not here

Backups, uptime monitoring, and log shipping are infrastructure. They cannot be
verified without a deployed environment and an account, so they remain open in
`TODO.md` rather than being marked done here.

# Ticket

A minimalist, Apple Journal-inspired fitness journal for CrossFit / HYROX athletes
and everyday habit tracking. Log anything by talking, typing, or snapping a
photo — Ticket parses it into structured, dated records, tracks PRs and
movement-complexity upgrades, pulls in Whoop / Garmin / Apple Health / Google
Health Connect, and gives coaches a clean client portal.

Core tabs: **Log · Ask · Stats · Feed** (Feed can be hidden in Account →
Manage Navigation), plus a role-gated **Coach** tab for coach accounts.

```
Ticket/
├── api/        # Fastify + TypeScript + PostgreSQL (Drizzle) backend
│   ├── src/data/       # seeded reference vocabularies (benchmarks, movements)
│   ├── src/modules/    # feature-oriented HTTP routes
│   └── src/services/   # domain services and persistence workflows
├── mobile/     # Expo React Native app (iOS + Android, TypeScript)
│   ├── src/components/ # reusable presentation components
│   ├── src/lib/        # shared client utilities and pure helpers
│   └── src/screens/    # feature screens
├── docs/       # architecture & decisions
└── preview/    # static project preview page (this thread's Preview tab)
```

## Quick start

Backend:

```bash
cd api
docker compose up -d            # PostgreSQL
cp .env.example .env            # set GEMINI_API_KEY
npm install
npm run seed                    # migrations + movement vocabulary + demo users
npm run dev                     # http://localhost:4000
```

### Using Supabase as the database

The backend is plain PostgreSQL (Drizzle + `pg`), so it runs unchanged on
Supabase — you just point `DATABASE_URL` at your hosted database.

1. Create a project at [supabase.com](https://supabase.com), then open
   **Settings → Database**.
2. Copy the **Session pooler** connection string (port **5432**), e.g.
   `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`.
   Do **not** use the Transaction pooler (port **6543**) — it doesn't support
   the session state (`set_config`) or prepared statements the API relies on.
3. In `api/.env`:
   ```env
   DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
   DATABASE_SSL=require
   ```
   For the **direct** (IPv6) connection instead, use `DATABASE_SSL=no-verify`
   (its certificate isn't publicly trusted).
4. Run migrations + seed, then start:
   ```bash
   cd api
   npm run seed
   npm run dev
   ```

> **RLS note:** on Supabase the connection string uses the `postgres` role,
> which owns the tables, so Postgres exempts it from Row-Level Security. For
> RLS to enforce, create a non-owner app role (e.g. `ticket_app`) via the SQL
> editor, grant it the required privileges, and point `DATABASE_URL` at it.

Mobile (needs a simulator/device, not Expo Go — native modules are used):

```bash
cd mobile
npm install
npx expo run:ios                # or npx expo run:android
```

The mobile package is an Expo native app, so its production artifact is created
by EAS Build or the native Xcode/Gradle projects rather than a Node `build`
script. For CI-safe JavaScript bundle validation on both native targets, run:

```bash
cd mobile
npm run bundle                # Metro resolves and exports iOS + Android bundles
```

`npm run bundle` validates the Expo/Metro graph and native-platform entrypoints;
it is not a signed IPA/AAB build. Use EAS Build (or Xcode/Gradle directly) for
release binaries after configuring signing credentials and build profiles.

Demo accounts (created by the seed, password `password123`):

- `coach@ticket.app` — coach account
- `athlete@ticket.app` — personal account

## Signup email verification

New accounts are created unverified: `POST /auth/signup` returns
`status: "pending_verification"` and delivers a 6-digit code, and no tokens are
issued until `POST /auth/verify` confirms it (login refuses unverified
accounts). Codes are HMAC-hashed at rest, expire after `OTP_TTL_MINUTES`, are
attempt-limited (`OTP_MAX_ATTEMPTS`), and resend is cooldown-limited.

Delivery is pluggable via `EMAIL_PROVIDER`:

- `console` (default, dev/test) — the code is printed to the server log only,
  never returned in an API response.
- `resend` — sends a real email through the [Resend](https://resend.com) HTTP
  API using `RESEND_API_KEY`.

All auth, AI, and tenant-data routes are rate-limited per IP **and** per user,
with a global per-IP ceiling (`GLOBAL_RATE_LIMIT_PER_MIN`) applied to every
endpoint.

## Bring-your-own AI key

AI features (Log parsing, Ask tab, chat) are paid for by the *user*, not the
app. Each user stores their own provider key, encrypted at rest with AES-256-GCM
(`ENCRYPTION_KEY`), and the server calls that provider with that key for that
user's requests only.

- Providers: **Gemini**, **OpenAI**, **Claude (Anthropic)**.
- Endpoints (all require auth):
  - `GET  /account/ai-key` → `{ provider, maskedKey, hasKey }` (never the raw key)
  - `POST /account/ai-key` → `{ provider, apiKey }` — verifies the key with a
    minimal 1-token call, then stores it encrypted.
  - `DELETE /account/ai-key` — removes the stored key.
- A user with no key hitting an AI endpoint gets a typed `NO_AI_KEY` (428) error;
  the mobile app shows an inline "Add your AI key" prompt instead of failing
  silently. **Manual logging never needs a key.**
- The server-side `GEMINI_API_KEY` is optional and unused by default — it's
  reserved for a future paid "use ours" tier.
- Voice transcription is Gemini-only for now; an OpenAI/Anthropic key covers
  text logging, photo/screenshot parsing, and the Ask tab.

### On-device text parsing (offline, no key needed)

Plain **text logging never needs a key**: the mobile app ships a quantized
Llama-3.2-1B-Instruct (GGUF, via `llama.rn`) that runs fully on-device with a
GBNF-constrained JSON schema, so text logs parse offline with zero cloud cost.
The model (~810 MB) downloads once after onboarding and is cached; if it's
unavailable (Expo Go, download failure, or a low-confidence parse) the app
falls back to the server's BYO-key path. **Voice and image logging always use
the server path** (transcription and vision require a hosted model), so those
two need a BYO key — the app prompts for it inline the first time they're used.

## Goals

Users can set targets — a lift number, a benchmark WOD time, a race time, or a
body-comp metric — via `POST /goals` and track them on the Stats tab. When a new
log matches an active goal (a lift PR, a benchmark score, a race distance, a
weigh-in note), the goal engine (`api/src/services/goals.ts`) auto-updates
`current_value` and flips the status to `achieved` the moment the target is hit
(higher-is-better for lifts, lower-is-better for times), surfacing a "goal hit"
alongside PRs in the log response. Coaches see a client's active/achieved goals
via `/coach/clients/:clientId/goals`.

## Benchmarks (named workout tracking)

The Stats tab is organized around named benchmarks — CrossFit girl/hero WODs
(Fran, Murph, Grace, …), lifts, HYROX, and races — instead of generic daily
volume. A seeded `benchmarks` reference table (`api/src/services/benchmarks.ts`,
28 entries) is matched against parsed logs (AI hint, workout title, part names,
or lift movements) and the scored value (time/weight/reps/rounds) is stored on
`workouts.benchmark_id` / `benchmark_value`.

- Endpoints (all require auth):
  - `GET /stats/benchmarks` — all benchmark definitions (for pickers)
  - `GET /stats/benchmarks/summary` — best + most-recent + attempt trend for
    every benchmark the user has logged
  - `GET /stats/benchmarks/:benchmarkId/history` — chronological attempts with
    delta vs. the previous attempt
- Mobile: benchmark cards with a sparkline open a detail screen with the full
  history chart and attempt list; movement PRs link to the same detail view.

## Coach dashboard

Coach accounts get a dedicated **Coach tab** (role-gated in the bottom nav) — no
more burying the portal in Account Settings. The client list shows last
activity (clients idle 3+ days are flagged amber), 30-day PR count, and active
goal count, with a live search bar and recent-client quick access. Tapping a
client opens Overview / Logs / Notes / Goals sections backed by
`GET /coach/clients/:clientId/overview`, `/logs` (paginated), and `/goals`.
Every client endpoint enforces the active coach↔client link (403 otherwise).

Client lifecycle management lives in two collapsible drawers at the bottom of
the roster: **Archived / Paused clients** (paused and archived clients move
there automatically, and return to the active list when reactivated) and an
**Advanced Client Management (Danger Zone)** drawer with a client picker for
status changes and permanent removal (with a confirmation dialog). Coach
private notes auto-save with a "Saved" indicator. A push-notification hook is
stubbed in `api/src/services/notifications.ts` for PR / goal-hit / inactivity
events.

## Safety, reporting, and blocking

Connected coach/client profiles now have Report and Block actions. Reports are
stored in `moderation_reports` with a status and timestamp, and blocks are stored
in `user_blocks`; blocked connections are revoked and removed from roster/data
access. Shared coach notes are sanitized and reject a baseline set of unsafe
content before storage.

API contracts:

- `POST /moderation/reports` — authenticated users report connected-account content.
- `GET /moderation/blocks` — list the current user's blocked accounts.
- `POST /moderation/blocks/:userId` — block a connected account and close the link.
- `DELETE /moderation/blocks/:userId` — unblock an account.

Reports must be monitored by the operator through the database/support workflow
and answered promptly; the app displays `support@ticket.app` as the contact
address. This is a safety control, not a replacement for an operational
moderation process.

## Design & UX

The UI follows a minimal, Apple Journal-inspired system: clean warm-white
surfaces (`#FAFAF8`), soft shadows instead of borders, generous whitespace,
system sans-serif typography, and a rust / navy / gold accent palette for data
hierarchy. No notebook lines, dashed borders, or decorative fonts.

UX conventions used across screens:

- **Unified Log** — the daily summary card sits at the top of one scrollable
  journal with the input bar always fixed at the bottom (no mode toggle).
- **Collapsible daily summary** — compact bar with a chevron; tap to expand the
  full day's entries.
- **Feed** — a real cross-day activity timeline with category filters
  (training / nutrition / recovery) and collapsible day sections.
- **Skeleton shimmer loading** on Stats, Feed, and Coach instead of spinners,
  plus **pull-to-refresh** on all three.
- **Haptic feedback** on PRs, goal hits, goal creation, and confirmations.
- **Consistent press feedback** on every tappable card, list row, and button;
  error banners include a Retry action.
- **Empty states** carry a clear message plus a next action, never blank space.

## Verification

- `cd api && npm run lint && npm run typecheck && npm test` — formatting/lint gate, typecheck, and unit tests
- `cd mobile && npm run lint && npm run typecheck && npm test && npm run bundle` — formatting/lint gate, app typecheck, mobile tests, and iOS/Android Metro bundle validation

Both packages use the same enforced Prettier policy (`.prettierrc.json`); `npm run lint` fails when checked-in files drift from that policy. Domain seed/reference data lives under `api/src/data`, separate from service logic.

## Docs

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full architecture,
tradeoffs, and the assumptions made on ambiguous requirements.

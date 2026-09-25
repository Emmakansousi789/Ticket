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

For daily simulator development, keep the Metro JS server running detached and
reload JS without a rebuild:

```bash
python3 .freebuff/metro_server.py   # port 8081, idempotent, survives sessions
xcrun simctl launch booted app.ticket.mobile
```

The iOS simulator cannot type into the sign-in screen, so development builds
auto-sign-in as the seeded `coach@ticket.app` account. That hook is gated on
`__DEV__` (`mobile/src/auth/devBypass.ts`) and resolves to `null` in any release
build, so it cannot reach the App Store — there is no manual "turn it off before
shipping" step to forget.

Xcode 26.4 note: the iOS Podfile pins the `fmt`/`glog`/`DoubleConversion` pods
to C++17 (Apple clang 21 rejects `fmt`'s consteval under C++20). Remove that
block once React Native vendors a newer `fmt`.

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

## AI parsing — on-device Llama, no user key setup

Ticket's parsing is powered by **on-device Llama**: the mobile app ships a
quantized Llama-3.2-1B-Instruct (GGUF, via `llama.rn`) that runs fully on-device
with a GBNF-constrained JSON schema, so **text logs parse offline with zero
cloud cost and zero setup** — no API key screen exists in the app. The model
(~810 MB) downloads once after onboarding (with redirect resolution and a stall
watchdog so it never hangs silently) and is cached in the app's documents.

- The user-facing BYO-key UI has been **removed**; Account Settings has no AI
  section. The server's `/account/ai-key` endpoints remain dormant for a future
  paid tier.
- **Voice and image logging** use the server path (transcription and vision
  need hosted models). To enable them, set a server-side `GEMINI_API_KEY` in
  `api/.env` — no user-facing configuration is required.
- If the on-device model is unavailable (Expo Go, download failure) or a parse
  comes back low-confidence, text falls back to the server path automatically.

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
`workouts.benchmark_id` / `benchmark_value`. The movement seed also includes
all **HYROX race stations** (Sled Push/Pull, Farmers Carry, Sandbag Lunges,
Burpee Broad Jumps, Wall Balls, Ski Erg) so station splits thread and PR like
any other workout.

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
system sans-serif typography, and a single muted terracotta accent (`#BC6B4F`)
used sparingly on active tabs, primary buttons, and small highlight labels.
No notebook lines, dashed borders, decorative fonts, or per-category colors.

UX conventions used across screens:

- **Unified Log** — the daily summary card sits at the top of one scrollable
  journal with the input bar always fixed at the bottom (no mode toggle).
- **One-tap repeat logging** — "Log again" chips above the input bar prefill
  your most recent distinct workouts; tap, tweak, send.
- **PR celebration** — a warm animated banner plus success haptic the moment a
  confirmed log produces a PR.
- **Progress story** — every workout thread opens with a narrative header
  (Started / Latest / N improvements) and per-session deltas: weight up,
  scaled up, time down, more volume.
- **Weekly recap** — a quiet "This week" card (workouts, active days, PRs)
  under the daily summary; hidden on empty weeks — no guilt mechanics.
- **Weekly digest mode** — optional Feed collapse to this week only, days
  folded, toggled in Stats → Manage Navigation.
- **Collapsible daily summary** — compact bar with a chevron; tap to expand the
  full day's entries.
- **Feed** — a real cross-day activity timeline with collapsible day sections
  (the old category filter chips were removed for the minimal aesthetic).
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

## Conventions

- **Component filenames are PascalCase.** Everything in `mobile/src/components/`
  matches its exported component, and import paths must match the filename
  _exactly_. macOS dev machines are case-insensitive by default, so a stale
  `../components/ui` import typechecks locally and still breaks Metro on Linux
  CI. Case-only renames also cannot be staged with a plain `git add` on such a
  checkout (`core.ignorecase=true` makes Git treat the two names as one file) —
  use `git -c core.ignorecase=false add -A <path>`.
- **Day keys come from `mobile/src/lib/dates.ts`.** Every `YYYY-MM-DD` key must
  be derived via `todayKey()`, `isoDayKey()`, `shortDate()`, or `dayKeyInTz()`
  rather than an inline `toISOString().slice(0, 10)`. That helper is the single
  place where timezone and invalid-input behavior is decided; a local copy of it
  is a bug waiting to diverge.

## Docs

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — full architecture, tradeoffs, and assumptions
- [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md) — code-level audit of CORS, rate limiting, error reporting, and secret management, with the open risks
- [docs/RELEASE_SIGNING.md](docs/RELEASE_SIGNING.md) — building and signing iOS/Android artifacts without an Expo account (the EAS alternative)
- [docs/DATA_INVENTORY.md](docs/DATA_INVENTORY.md) — complete data-collection inventory (source of truth for legal docs and store privacy forms)
- [docs/PRIVACY_POLICY.md](docs/PRIVACY_POLICY.md) — adopted Privacy Policy text (Texas jurisdiction, TDPSA rights), awaiting hosting + support email
- [docs/TERMS_OF_SERVICE.md](docs/TERMS_OF_SERVICE.md) — adopted Terms of Service text (Texas jurisdiction), awaiting hosting + support email
- [docs/STORE_LISTING_DRAFT.md](docs/STORE_LISTING_DRAFT.md) — App Store / Play listing copy, review notes, and Data Safety answers
- [docs/EMAIL_SETUP.md](docs/EMAIL_SETUP.md) — activating production email (Resend)
- [TODO.md](TODO.md) — the release-readiness checklist and everything still outstanding

For the app's legal surfaces (`mobile/src/legal.ts`), the URL constants still
point at placeholders — replace them with the hosted URLs before submission
(Apple rejects apps whose legal links 404).

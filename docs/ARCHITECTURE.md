# Ticket — Architecture & Decisions

Ticket is a CrossFit / HYROX athlete tracking app with a conversational logging
surface, wearable sync, and coach accounts. This document records the technical
decisions and the rationale behind them, plus the assumptions made where the
requirements were ambiguous.

> Ticket is the product name used consistently across the app, API, and
> OAuth deep links.

---

## 1. System shape at a glance

```
┌───────────────────────────────┐        ┌──────────────────────────────────────┐
│  React Native (Expo) app      │        │  Node + TypeScript API (Fastify)     │
│  iOS + Android                │  HTTPS │                                      │
│  ┌─────────────────────────┐  │ ─────► │  ┌────────────┐   ┌───────────────┐  │
│  │ Home (AI log: text/     │  │        │  │ Auth       │   │ Gemini AI     │  │
│  │ voice/photo)            │  │        │  │ (JWT+rt)   │   │ text/audio/   │  │
│  ├─────────────────────────┤  │        │  └────────────┘   │ image parsing │  │
│  │ Query (ask my history)  │  │        │  ┌────────────┐   │ + RAG answers │  │
│  ├─────────────────────────┤  │        │  │ Timeline   │   └───────────────┘  │
│  │ Stats / History         │  │        │  │ + PR engine│                      │
│  ├─────────────────────────┤  │        │  └────────────┘   ┌───────────────┐  │
│  │ Coach (client list)     │  │        │  ┌────────────┐   │ Wearable sync │  │
│  └─────────────────────────┘  │        │  │ Coach code │   │ Whoop/Garmin  │  │
│                               │        │  └────────────┘   │ /Apple Health │  │
│  Secure store (Keychain /    │        │                    └───────────────┘  │
│  Keystore) for access+refresh│        │                    PostgreSQL         │
└───────────────────────────────┘        └──────────────────────────────────────┘
```

### Key principle

The **timeline** is the spine of the whole data model. Every fact a user or a
wearable produces — a workout, a macro day, a night of sleep, a recovery score —
is a *dated entry* on that user's timeline. Backdating and wearable imports are
not special cases; they are just entries with an explicit `entry_date`. This is
what makes "log it from two days ago and have it land on the right day" and
"pull Whoop sleep into the same feed as manual logs" fall out of one model.

---

## 2. Frontend: React Native via Expo

**Choice: React Native + Expo (SDK 53), TypeScript, React Navigation.**

Rationale:

- The requirements explicitly target iOS and Android, and Expo is the
  lowest-friction, most production-credible way to ship a React Native app in
  2026: over-the-air updates, config plugins for native modules, and a single
  build pipeline.
- The UI ceiling is three or four tabs. React Navigation (bottom tabs + native
  stack) maps directly onto that without a routing framework's ceremony.
- Sensitive tokens live in the platform keychain/keystore via
  `expo-secure-store`; no tokens are ever persisted to AsyncStorage or logged.

**Flutter tradeoff (flagged, as requested):** Flutter is *not* a better fit
here. The two strongest cases for Flutter in the wearable space are (a) a
first-party Apple Watch companion app and (b) reusing Google's Wear OS support —
neither is a requirement. Whoop and Garmin expose OAuth2 + REST APIs with no
mobile SDK advantage on either framework, and Apple HealthKit is fully usable
from RN via `react-native-health`. The team's single-language story (TS across
app + API + shared types) outweighs Flutter's marginal Watch advantage. If a
native Apple Watch app becomes a requirement later, that is a specific, isolated
reason to revisit Flutter or add a SwiftUI watch target.

Native modules used (all require a development build, not Expo Go):

| Concern                | Module                                              |
| ---------------------- | --------------------------------------------------- |
| Secure token storage   | `expo-secure-store`                                 |
| Photo upload           | `expo-image-picker`                                 |
| Voice recording        | `expo-av` (raw audio → Gemini for STT+parse)        |
| Apple Health read      | `react-native-health` (config plugin)               |
| Notifications (future) | `expo-notifications` (out of scope for v1)          |

### API base URL

`API_URL` (`mobile/src/api/client.ts`) comes from `EXPO_PUBLIC_API_URL`, which
each build profile sets in `mobile/eas.json`:

| Profile | `EXPO_PUBLIC_API_URL` |
| --- | --- |
| `development` | `local` |
| `preview` | `local` |
| `production` | `https://ticket-kiff.onrender.com` |

`local` (and an unset or blank value) resolves to the per-platform loopback used
for development only — `http://localhost:4000` on iOS/macOS,
`http://10.0.2.2:4000` on the Android emulator. A dev build that boots with the
variable unset says so in the Metro console. The value is inlined at bundle
time, so a Release build always talks to the deployed API.

### Splash font gate

The Caveat handwriting face is decoration, never a gate. It is not registered
with the OS in a Release build (no `UIAppFonts` entry), so `useFonts` can stay
pending forever — and the splash renders above every provider, so a stuck load
used to strand the app on startup. `mobile/src/lib/fontGate.ts` caps the wait at
`FONT_LOAD_TIMEOUT_MS`; on error *or* timeout the face is swapped for the system
font and the app starts anyway.

---

## 3. Backend: Node + TypeScript + Fastify + PostgreSQL

**Choice: Fastify (Node/TS), PostgreSQL, Drizzle ORM.**

- **Fastify**: fast, schema-first validation built in, mature plugin ecosystem,
  first-class TypeScript. Express would also work; Fastify's built-in schema
  validation + serialization is a genuine safety win for AI-parsed data.
- **PostgreSQL**: the timeline, PR engine, and coach relationships are
  relational; `JSONB` columns give flexibility for provider-specific wearable
  payloads and AI-structured records without schema churn.
- **Drizzle ORM**: TypeScript-first schema (no codegen binary, no engine
  download), SQL migrations, type-safe queries. Prisma is equally valid; Drizzle
  was chosen for zero-runtime-binary simplicity and because the schema lives in
  the same language as the rest of the repo. (This is also what makes the
  backend typecheckable in a clean CI environment with no external services.)

No native Node modules are required by the API — password hashing uses Node's
built-in `crypto.scrypt`, crypto uses `node:crypto`, JWT uses `jose` (pure JS),
and `pg` runs over its pure-JS transport.

### Why self-hosted auth rather than a hosted provider

The request asked for an auth provider choice. This repo implements **email +
password with self-contained sessions** (Argon2-equivalent KDF via `scrypt`,
short-lived JWT access tokens, rotating opaque refresh tokens) so the app runs
with zero external auth dependency. The tradeoff is documented in
`docs/ARCHITECTURE.md#auth`: a hosted IdP (Clerk, Auth0, Supabase Auth) removes
the password-storage and token-rotation surface area at the cost of a runtime
dependency and per-MAU pricing. The auth module is isolated behind a single
interface (`src/modules/auth`) so swapping in a hosted IdP later is contained.

**Explicitly chosen, and swappable:** the password KDF is `scrypt`
(N=16384, r=8, p=1) because it ships in Node with no native build. Argon2id is
the gold standard and should replace it if the deployment adds
`@node-rs/argon2`; the call site is a single function so the swap is trivial.

Signup email verification is delivered through a pluggable mailer
(`EMAIL_PROVIDER=console|resend`); see `docs/EMAIL_SETUP.md` for the Resend
activation steps.

---

## 4. Gemini wiring

All AI parsing routes through Gemini. One thin client
(`src/services/gemini.ts`) wraps the REST `generateContent` endpoint so the
model, schema, and retry policy are configurable in one place.

| Capability                  | Gemini input                          | Output contract                          |
| --------------------------- | ------------------------------------- | ---------------------------------------- |
| Freeform text log           | text + user's movement vocabulary     | structured `entry` JSON (schema-enforced) |
| Voice log                   | raw audio (inline `audio/*`)          | transcript + structured entry            |
| Photo log (whiteboard/MFP)  | image bytes + optional clarifying msg | structured entry (workout or macros)     |
| "Ask my history" query      | question + retrieved history context  | answer + source entry ids                |

Defense in depth on AI output (a hard requirement):

1. Gemini is asked for a strict JSON **response schema** (`responseMimeType:
   application/json`).
2. The response is re-validated with **Zod** on our side; schema violations are
   treated as parse failures, never trusted.
3. Every parsed entry carries a `confidence` score (0–1) and a
   `needs_confirmation` flag from the model.
4. Below a confidence threshold (or on any schema/transport failure), the API
   returns a `AMBIGUOUS_INPUT` / `PARSE_FAILED` result that the client turns
   into a confirm/manual-edit sheet — never a silently-wrong record.
5. AI-generated text answers to queries are labelled as AI and carry the source
   entry ids so the UI can show "based on N entries."

**Voice-to-text routes through Gemini** (per requirement): the app records
audio and the API sends the audio bytes to Gemini, which returns both a
transcript and the structured parse in one call — so "voice → structured entry"
is a single Gemini round trip, not a third-party STT + Gemini.

### Rate limiting & abuse protection

- Per-user and per-IP sliding-window rate limits on all AI endpoints
  (`src/middleware/rateLimit.ts`), with stricter limits on unauthenticated
  signup/login.
- Hard byte limits on image/audio payloads and text length before anything
  reaches Gemini.
- A budget/allowlist concept is stubbed in env (`AI_MAX_*`) so a per-request
  token/cost cap can be enforced by a proxy without code changes.
- In-memory store for a single instance; the limiter is behind an interface so
  a Redis-backed store drops in for multi-instance deploys.

---

## 5. Data model (per-user timeline)

See `api/src/db/schema.ts` and `api/migrations/0001_init.sql` for the source of
truth. High-level model:

- **users** — `role` ∈ `personal | coach`. A coach is a superset of a personal
  account (they have their own timeline *and* a client roster).
- **timeline_entries** — one row per dated fact: `entry_date`, `entry_type`
  (`workout | macros | sleep | recovery | strain | stress | activity | note`),
  `source` (`ai_chat | ai_voice | ai_image | manual | whoop | garmin |
  apple_health`), `payload` JSONB (provider/AI-specific), and a `confidence`.
- **workouts / workout_parts / workout_sets** — typed relational detail for
  multi-part WODs (each part = a scoring style, each set = a movement with
  load/reps/time/distance). A workout points at its timeline entry.
- **macros** — typed daily/meal macro rows, keyed to `entry_date`.
- **movements** — canonical movement names + aliases + a **progression model**
  (`progression_family` + `progression_rank`) that encodes "step-ups → box
  jumps" as ordered siblings, not free text.
- **pr_records / progression_events** — per-movement PRs and the
  "harder variation unlocked" events, computed by the PR engine.
- **wearable_connections** — OAuth connections with **encrypted** access +
  refresh tokens (AES-256-GCM envelope encryption, see §7).
- **coach_codes / coach_client_links** — coach↔client linking.

### Movement progression (PR intelligence)

Movements belong to a `progression_family` and carry a `progression_rank`.
Examples:

| family            | rank 1          | rank 2        | rank 3          |
| ----------------- | --------------- | ------------- | --------------- |
| step-up → box jump| box step-ups    | low box jumps | box jumps       |
| squat depth       | box squat       | parallel squat| ass-to-grass    |

Rules enforced by the PR engine (`src/services/prEngine.ts`):

- A **PR** fires when a set beats the best recorded value for that exact
  movement on a `weight / reps / time / distance` metric.
- A **progression event** fires the first time a user logs a movement whose
  `progression_rank` exceeds their previous best rank *within the same family*
  (e.g., first box jump after a history of step-ups). This is a distinct,
  positive event even if the load is lower.
- Aliases ("power clean" vs "clean") resolve to one canonical movement so PRs
  are not fragmented by phrasing.

---

## 6. Wearable sync layer

| Provider      | Auth                          | What we pull                                             |
| ------------- | ----------------------------- | -------------------------------------------------------- |
| Whoop         | OAuth2 Authorization Code + PKCE, refresh tokens | sleep, recovery, strain, stress, workouts |
| Garmin        | OAuth 1.0a (Garmin Health API) | sleep, stress, activities/HR |
| Apple Health  | HealthKit on-device (no OAuth) | sleep, HRV, workouts, active energy, resting HR |
| Google Health Connect | Health Connect on-device (Android, no OAuth) | sleep, HR, steps, exercise, active energy |

- **Whoop/Garmin**: the API performs the OAuth redirect itself
  (`/wearables/:provider/connect` → provider → `/wearables/:provider/callback`),
  stores the **encrypted** token pair, and a background sync job (invoked via
  `POST /wearables/sync` and a cron entry point `src/jobs/syncWearables.ts`)
  diffs against the provider's "since last sync" cursor and appends
  `timeline_entries`. Tokens are refreshed with a single-flight lock and
  rotated on refresh.
- **Apple Health / Google Health Connect**: data never leaves the device
  except through our own read-and-post. The app reads samples on-device and
  posts them to `POST /wearables/apple-health/ingest` (HealthKit) or
  `POST /wearables/google-health-connect/ingest` (Health Connect) as
  authenticated user data. There is **no** OAuth token to store — only a
  consent state row per provider.

Every provider conforms to one interface (`src/services/wearables/types.ts`) so
adding a fifth provider is mechanical.

### Secure handling of OAuth tokens

Tokens are encrypted at rest with **envelope encryption**
(`src/lib/secretBox.ts`): a per-connection random data key (DEK) encrypts the
token; the DEK is wrapped by a master key (KEK) from env. The DB never sees
plaintext tokens, and access tokens are only decrypted transiently inside the
sync service. `DATA_ENCRYPTION_KEY` is the KEK in dev; in production this is a
cloud KMS-wrapped key.

---

## 7. Security & error-handling checklist

- **Auth/session**: scrypt password hashing, 15-minute JWT access tokens,
  rotating opaque refresh tokens (hashed at rest), logout revokes the refresh
  family, refresh-token reuse is detected and revokes the whole chain.
- **AI endpoints**: per-user + per-IP rate limits, payload size caps, Zod
  re-validation, confidence gating, graceful `AMBIGUOUS_INPUT` / `PARSE_FAILED`
  fallbacks, and retries with exponential backoff + jitter on Gemini calls.
- **Health data**: wearable payloads and OAuth tokens are encrypted at rest;
  coach access to a client's data is only granted through an **active
  `coach_client_links` row** (checked server-side on every request — never
  trusted from the client).
- **Input validation**: every route declares a Zod schema; unknown fields are
  stripped; IDs are validated; date ranges are clamped.
- **Uploads**: images/audio arrive as base64 JSON with a hard byte cap and MIME
  allowlist before Gemini sees them.
- **Error model**: one `ApiError` class with typed codes
  (`VALIDATION`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `RATE_LIMITED`,
  `AI_PARSE_FAILED`, `AMBIGUOUS_INPUT`, `PROVIDER_ERROR`, `CONFLICT`,
  `INTERNAL`) mapped to HTTP statuses and a consistent JSON envelope.

---

## 8. Assumptions (flagged before finalizing)

1. **No existing codebase**: I treat `Ticket/` as greenfield. The previous
   Flutter snapshot in the parent repo was already staged for deletion and is
   not reused.
2. **Account model**: signup is email + password with a role toggle. No social
   login or SSO in v1 (the auth module is swappable for a hosted IdP).
3. **Apple Health is iOS-only and consent-based**: no OAuth token; the app reads
   HealthKit and posts to the API. On Android this provider is hidden.
4. **Whoop/Garmin are OAuth2**: Garmin requires a Garmin Health developer
   account; Whoop requires an approved developer account. The code paths are
   complete and validated against the documented APIs, but live credentials are
   required to exercise them end-to-end.
5. **Voice formats**: Gemini audio input requires a supported container
   (16-bit PCM WAV for the widest model support). The app records to that
   format; the API documents and validates the MIME type.
6. **PR "improvement" semantics**: a PR is a new best *value* per metric per
   canonical movement; a progression event is a first-time harder *variation*
   within a family. Weight/time/distance/reps are the four metrics tracked.
7. **Backdating authority**: for AI logs, if the model detects a non-today date
   it returns `entry_date` + `needs_confirmation`; the API always stores the
   confirmed date. Manual entry accepts an explicit date.
8. **Single-region, single-instance for dev**: the rate limiter and queue are
   in-memory with clean interfaces for Redis/queue backends in production.

---

## 9. Repository layout

```
Ticket/
├── api/                  # Fastify + TS + Drizzle backend
│   ├── migrations/       # SQL migrations
│   ├── src/
│   │   ├── db/           # schema + client + migrate
│   │   ├── lib/          # errors, secretBox, validation, ids, dates
│   │   ├── middleware/   # auth, roles, rate limit, coach access
│   │   ├── services/     # gemini, parser, prEngine, timeline, wearables/
│   │   ├── modules/      # auth, ai, timeline, workouts, macros,
│   │   │                 #   wearables, coach, query
│   │   └── jobs/         # wearable sync entry point
│   └── test/             # unit tests (parser, prEngine)
├── mobile/               # Expo React Native app (4 tabs)
└── docs/                 # this document
```

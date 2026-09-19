# Ticket — Complete Data Collection Inventory

**Purpose:** source-of-truth inventory for the Privacy Policy, Terms of Use, Apple
App Privacy labels, and Google Data Safety form. Derived from a code audit of
`api/migrations/` (0001–0021), `api/src/services/`, `api/src/modules/`, and
`mobile/src/` on 2026-09-18. Update this file whenever the schema changes.

**Operator jurisdiction:** Texas, United States. **Support email:**
`SUPPORT_EMAIL_PLACEHOLDER`.

---

## 1. User Account & Auth Data

**Stored in:** `users`, `verification_codes`, `refresh_tokens`, `user_ai_settings`, `coach_codes` (PostgreSQL)

| Data point | Column / table | Notes |
|---|---|---|
| Email address | `users.email` (unique) | Primary identifier; also stored (unhashed) in `verification_codes.email` for OTP delivery |
| Password | `users.password_hash` | **scrypt-hashed** — plaintext never stored or logged |
| First / last name | `users.first_name`, `last_name` | Optional; also folded into `display_name` |
| Display name | `users.display_name` | Shown to linked coaches |
| Phone number | `users.phone` | Optional, max 40 chars |
| Account role | `users.role` | `personal` (athlete) or `coach` |
| Timezone | `users.timezone` | For day-bucketing of entries |
| Email verification state | `users.email_verified` | Accounts unverified until OTP confirms |
| OTP verification codes | `verification_codes.code_hash` | **HMAC-hashed at rest**; attempt-limited, expiring; `purpose`, `attempt_count`, `consumed_at` audit fields |
| Session refresh tokens | `refresh_tokens.token_hash` | **Hashed**; rotation family (`family_id`, `rotated_from_id`), revocation (`revoked_at`), expiry |
| Device user-agent | `refresh_tokens.user_agent` | Stored per session for session management |
| Terms / health consent timestamps | `users.terms_agreed_at`, `users.health_consent_agreed_at` | Legal acceptance records |
| Newsletter opt-in | `users.newsletter_opt_in` | Marketing consent flag |
| Unit preference | `users.unit_preference` | metric / imperial |
| Macro goals | `users.macro_goals` (JSONB) | Optional calories/P/C/F targets |
| Notification preferences | `users.notification_prefs` (JSONB) | Nudge/summary toggles + frequency |
| Push tokens | `users.push_tokens` (JSONB array) | Expo push tokens, registered on permission grant |
| Profile photo | `users.avatar_url` | URL pointing to Supabase Storage object (`<userId>.jpg`); processed/resized server-side at upload |
| Body metrics (onboarding) | `users.height_cm`, `users.weight_kg`, `users.coaching_details` | Optional; coaching_details is coach-profile text (≤500 chars) |
| Dormant: BYO AI key | `user_ai_settings.ai_api_key_encrypted` | Encrypted (secret-box). UI removed — table remains for future server-side key support |

**Auth flow data in transit:** signup posts email, password, confirm, name,
optional phone/role/timezone/coach-code; login posts email + password; verify
posts the 6-digit code. All rate-limited per-IP and per-user.

---

## 2. Wearable & Health Integration Data

**Stored in:** `wearable_connections` (tokens + sync state), `timeline_entries` (health payloads, encrypted)

### Connection records — `wearable_connections`
| Data point | Notes |
|---|---|
| Provider | `whoop` \| `garmin` \| `apple_health` \| `google_health_connect` |
| OAuth access token | **Encrypted at rest** (`access_token_enc`, secret-box AES) |
| OAuth refresh token | **Encrypted at rest** (`refresh_token_enc`) |
| Token expiry | `access_token_expires_at` |
| Granted scopes | `scopes` (JSONB) — e.g. Whoop `read:recovery read:sleep read:workout read:profile` |
| External user id | `external_user_id` — provider-side athlete ID |
| Sync state | `status`, `last_synced_at`, `last_sync_cursor` |

### Metrics synced per provider — into `timeline_entries` (type → payload)
| Provider | Metrics |
|---|---|
| **Whoop** (OAuth) | Recovery score; Strain + kilojoule (per cycle); Sleep performance, sleep score, nap flag; Activity (sport ID, score) |
| **Garmin** (OAuth 1.0a, Wellness API) | Sleep sessions (`/sleeps`); Stress details (`/stressDetails`); Activities (`/activities`) |
| **Apple Health** (on-device read → POST) | Sleep; workouts; heart rate; HRV; resting heart rate; active energy; steps — no OAuth token exists; data is read on-device and pushed to `/wearables/apple-health` |
| **Google Health Connect** (on-device read → POST) | Same sample shape as Apple Health via `/wearables/health-connect` |

**Encryption:** health payloads in `timeline_entries.payload` are **encrypted at
rest** (`services/timeline.ts` — `_enc` envelope via secret-box). Provider
dedupe external IDs (`provider_external_id`) are stored in plaintext for sync
idempotency.

**Revocation:** deleting the connection removes tokens (cascade on account
deletion); users can also revoke at the provider side.

---

## 3. Fitness & Nutrition Logs (user-generated)

**Stored in:** `timeline_entries` (+ child tables `workouts` → `workout_parts` → `workout_sets`, `macros`, `pr_records`, `progression_events`, `goals`, `workout_threads`)

### Ingestion methods — `POST /ai/log`
| Input | Path | What is stored |
|---|---|---|
| **Text** | Parsed **on-device** by quantized Llama-3.2-1B (GGUF, llama.rn, GBNF-constrained) | Structured workout/macro/note JSON sent to API; **raw text and model never leave the device** for text logs |
| **Voice (audio)** | Uploaded (base64, ≤`AI_MAX_AUDIO_BYTES`) → **Gemini transcription + parse** | Transcribed structured entry; audio itself is **not persisted** — only the parsed result |
| **Image** (incl. MyFitnessPal screenshots) | Uploaded (jpeg/png/webp, ≤`AI_MAX_IMAGE_BYTES`) → **Gemini vision** | Parsed calories/macros (or workout text); image itself is **not persisted** — only parsed values |
| Manual edits | App forms | Direct entry |

### What's stored per entry
- **`timeline_entries`**: user, date, `entry_type` (workout/macros/sleep/recovery/strain/stress/activity/note/mood), `source` (ai_chat/ai_voice/ai_image/manual/whoop/garmin/apple_health/google_health_connect), `payload` JSONB (e.g. note text, mood score, categories, thread ID), AI `confidence`, provider dedupe ID
- **`workouts`/`workout_parts`/`workout_sets`**: movement names, weights, reps, distances, times, box heights, round structure, RX/scaled context tags
- **`macros`**: date, meal name, calories, protein_g, carbs_g, fat_g
- **`pr_records`**: movement, category, value (weight/time/reps), e1RM (Epley)
- **`progression_events`**: PR detection trail — `kind` (numeric/`equipment_change`/movement upgrade), `detail` (e.g. box 20in → 24in)
- **`goals`**: type, name, target value/unit, current value, deadline, status
- **`workout_threads`**: fuzzy-matched workout lineage (movement-set signatures)

**Free-text note content** is stored verbatim in `payload.text` — treat as
user-generated content subject to moderation rules.

---

## 4. Coaching & Social / Moderation Data

**Stored in:** `coach_client_links`, `coach_codes`, `coach_notes`, `moderation_reports`, `user_blocks`

| Table | Data collected | Purpose |
|---|---|---|
| `coach_codes` | Coach's permanent invite code (≤24 chars), attempt counters, optional expiry | Client→coach linking via `POST /coach/connect` |
| `coach_client_links` | coach_id, client_id, status (pending/active/…), timestamps, **coach's private roster note** (`coach_notes` text col), client_status (active/paused/archived) | Relationship + roster management |
| `coach_notes` | Coach-authored note body per client, with created/updated timestamps | Shared coaching journal (client-visible per product spec) |
| `moderation_reports` | reporter_id, target_user_id (SET NULL on delete), content_type, content_id, reason enum, free-text details, status, timestamps | UGC reporting (Guideline 1.2) |
| `user_blocks` | blocker_id, blocked_id, timestamp (unique pair, no self-block) | User blocking |

**Coach visibility scope (enforced by code + RLS):** coaches can view a linked
client's workouts, PRs, goals, macros, sleep/recovery metrics, and shared
notes. Coaches **cannot** view: passwords, AI keys (`user_ai_settings` is
strictly single-tenant by policy), notification prefs, or wearable OAuth
tokens (`wearable_connections` is owner-only by policy).

**Deletion cascades (both directions):** deleting a coach cascades
coach_client_links, coach_codes, coach_notes → clients keep their own records.
Deleting a client cascades their links/notes → coach retains nothing
client-owned. Moderation reports by the deleted user cascade; reports *about*
them anonymize the target (SET NULL).

---

## 5. Storage Locations & Third-Party Services

| Location / processor | What it holds | Configuration |
|---|---|---|
| **PostgreSQL** (Supabase in production; local Docker in dev) | All tables above — system of record | Row-Level Security with `ticket_user_id()`/`ticket_can_view()` on every tenant table; per-user crypto for secrets |
| **Supabase Storage** (bucket via `SUPABASE_STORAGE_BUCKET`) | Profile avatar images only (`<userId>.jpg`) | Service-role key server-only; object deleted on avatar removal and account deletion (fails loudly if misconfigured) |
| **Device (mobile app documents dir)** | Quantized Llama GGUF model (~784 MB); token storage via expo-secure-store; small prefs via AsyncStorage (onboarding, digest/feed toggles, walkthrough) | Journal text parsing happens here — text logs need no cloud |
| **Google Gemini API** (server-side, `GEMINI_API_KEY`) | Voice audio + images **in transit only** for transcription/vision parsing of the specific entry; parsed result is stored, media is not persisted by Ticket | Subject to Google's API data-processing terms |
| **Resend** (`EMAIL_PROVIDER=resend`) | Email address + 6-digit OTP for verification emails; `console` provider (dev) prints to server log instead | Activation steps in `docs/EMAIL_SETUP.md` |
| **Expo Push API** (`EXPO_ACCESS_TOKEN` + `EXPO_PROJECT_ID`) | Expo push tokens + notification payloads (PR/goal/nudge/summary events) | No-ops safely with a log line when credentials absent |
| **Whoop / Garmin OAuth APIs** | OAuth token exchange + metric pulls only | Tokens encrypted at rest; scopes documented above |
| **HuggingFace CDN** | One-time model file download (public asset; no user data sent) | Redirect-resolved + stall-watched in `modelManager.ts` |

### Data NOT collected
- No advertising/analytics SDKs, no ad identifiers, no third-party trackers
- No precise location (timezone string only)
- No payment data (no payments exist)
- No contacts, photos library contents (photos are user-picked per entry), microphone recordings (transcribed, not stored), or biometric templates

### Retention & deletion summary
- Everything is retained while the account is active.
- `POST`/in-app **account deletion** erases all rows via FK cascades + avatar
  storage object; verification codes and refresh tokens cascade with the user.
- Export: `GET /account/export.json` and `/account/export.csv` cover timeline,
  workouts/sets, macros, PRs, goals — the user's full record.

---

*This file feeds `docs/PRIVACY_POLICY_DRAFT.md`, `docs/TERMS_OF_USE_DRAFT.md`,
and the store privacy forms. When any migration adds a table or column that
holds user data, update section 1–4 here in the same change.*

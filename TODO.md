# App Store / Google Play release readiness

**Current status: NOT READY TO SUBMIT.** The application code and Metro bundle checks are in place, but release signing, production configuration, store metadata, native health testing, and final legal assets are still required. This section is the finish-line checklist; it is not a substitute for App Store Connect or Play Console policy review.

## Recently completed (2026-09-25, release-safety and production-readiness pass on `feature/code-quality-audit`)

- [x] **Demo credentials removed from the release path for the TestFlight build.** The `__DEV__` gate alone was not enough: `DEV_AUTO_LOGIN` is a *value*, not a branch, so the `coach@ticket.app` / `password123` string survives minification even when `__DEV__` is false. `DEV_AUTO_LOGIN` is now hard-`null` in committed source. Simulator auto-login is therefore gone and must be restored by hand for local testing; this is the deliberate trade, since a shippable artifact should contain no live credential.
- [x] Two mobile commits cherry-picked to `main` so TestFlight builds from `main` are safe: the `__DEV__` gate (`e0275b0`) and the role-enum / background-modes fix (`b6388d5`). The remaining nine audit commits stay on `feature/code-quality-audit` — notably the CORS boot guard, which would refuse to start the Render service if `CORS_ORIGINS` is still `*`.

- [x] `isoDayKey(null)` hazard fixed — see the code-quality section below for the full write-up. One-line guard, `undefined` behavior deliberately unchanged and documented as a known limitation on the device-testing item.
- [x] Release-safety fix: the seeded demo auto-login is now gated on `__DEV__` instead of a manual "remember to null this before shipping" step. Release builds can no longer sign users in as `coach@ticket.app`. 3 new tests; the mobile test glob now covers `src/auth`.
- [x] `docs/PRODUCTION_READINESS.md` written: code-level audit of CORS, rate limiting, error reporting, and secret management, with a pass/risk table. Found two real risks (default-open CORS, spoofable rate-limit IP) and confirmed secret hygiene is clean.
- [x] `docs/RELEASE_SIGNING.md` written: the no-EAS signing path for both platforms. Surfaced that Android `buildTypes.release` still points at the debug signing config, and that `android/gradle.properties` is git-tracked (so keystore secrets must come from env vars).
- [x] `.gitignore` widened to `preview/_sim.png.tmp.*` and the three temp blobs committed to `main` in `1c41e8f` were untracked. Done on its own branch (`chore/ignore-preview-tmp`) because it changes `main`'s tracked tree rather than app source, so it is easier to review and revert alone. **Awaiting merge.**
- [x] Stale docs corrected: the "Missing Assets" section claimed the repo had no EAS configuration (it has, since the `eas.json` commit).

### Still open, and only you can close these

Each of these needs an account, a credential, a hosting decision, a device, or a
product call. They are listed here so the handoff is unambiguous:

- **API hosting — RESOLVED 2026-09-28, deployed to Vercel.** The dead Render free-tier service (`ticket-kiff.onrender.com`) is replaced by a serverless deployment of the same Fastify app: `https://ticket-api-phi.vercel.app/api` (project `ticket-api`, entry `api/api/index.ts`, routing via the rewrite in `api/vercel.json`, secrets via `vercel env` — verified live with demo logins and typed error paths). `mobile/eas.json` preview/production profiles now point at the new URL. Known trade-offs while on Vercel's serverless: the in-memory rate limiter is per lambda instance (limits approximate — move to Redis for hard limits), cold starts add latency to the first request after idle, and the DB must stay on the session pooler (5432) for RLS context. `render.yaml` is now vestigial and can be deleted whenever convenient.

- **Resend (production email):** sign up at resend.com → API Keys → create a key → Domains → verify your domain with the DNS records they give you → set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY=re_...`, and `EMAIL_FROM=Ticket <no-reply@yourdomain.com>` in the production env. Until then `EMAIL_PROVIDER` defaults to `console` and signup codes are only printed to the server log — nobody receives an email. Test with `npx tsx scripts/test-email.ts you@email.com`.
- **Apple Developer Program:** pay the annual fee, activate the App ID for `app.ticket.mobile`, create the App Store Connect record, and set the signing team in Xcode.
- **Google Play developer account:** verify developer identity, create the app record for `app.ticket.mobile`, and enable Play App Signing.
- **EAS (if you take that path):** `eas login`, `eas init`, then `eas credentials`. For live push you additionally need `EXPO_ACCESS_TOKEN` and `EXPO_PROJECT_ID` in the API env — until then `sendPush` no-ops with a log line.
- **Hosting the legal pages:** the final Privacy Policy and Terms text already exist in `docs/`, but they must live at public HTTPS URLs before you replace the three placeholders in `mobile/src/legal.ts` (`PRIVACY_POLICY_URL`, `TERMS_URL`, `SUPPORT_EMAIL`). Apple rejects apps whose legal links 404. You also need a monitored support inbox.
- **Supabase (2026-09-28: auth verified end-to-end):** the `Ticket` project (`bptlrswcihatcdssxwvu`) now holds the full schema — all 23 migrations recorded, including `0023_supabase_auth_link` — and `api/.env` points at its session pooler with a fresh database password (reset 2026-09-28; the old one was dead). Demo accounts `coach@ticket.app` / `athlete@ticket.app` (`password123`) are seeded as confirmed Supabase Auth identities and sign in against the live API stack. Remaining Supabase work: configure the Storage bucket for avatars, and decide SMTP before opening signups to real testers (Supabase's built-in email is rate-limited to a handful per hour).
- **Configure custom SMTP in Supabase before opening signups to real testers.** Dashboard → Project Settings → Authentication → SMTP. Supabase's built-in email sender is hard rate-limited to a handful of messages per hour, which is fine for the two demo accounts but means real testers' verification emails silently stop arriving — and an unverified tester cannot sign in at all. Verify the custom SMTP provider with a test signup end-to-end (email arrives, code verifies) before inviting anyone.
- **Rotate the Supabase service-role key and the database password.** Both were briefly visible in a browser-view transcript during the 2026-09-28 session (the API-keys page with the secret revealed, and the password-reset dialog). Rotate in Dashboard → API Keys (roll the secret key) and Project Settings → Database (Reset password), then immediately update `api/.env`: `SUPABASE_SERVICE_ROLE_KEY` and the password inside `DATABASE_URL` (rebuild the session-pooler URL after the reset). Update the same values wherever the API deploys once hosting exists. Do both before any real users sign up.
- **AI key:** if you want an end-to-end cloud AI trace, supply a real `GEMINI_API_KEY` server-side. Voice and image logging need it; on-device text parsing does not.
- **CORS + rate-limit topology:** set `CORS_ORIGINS` to a specific host in production, and tell me whether the API sits behind a proxy that rewrites `X-Forwarded-For` or is directly exposed — that decides whether the rate-limit IP finding needs a code change.
- **Backups, monitoring, error reporting:** pick a host and vendors, and set up automated database backups, uptime monitoring, and a log/error destination. All need accounts.
- **Physical-device verification:** HealthKit / Health Connect permissions and ingest, `llama.rn` download, notifications, biometrics, image upload, offline queues, haptics, and the deletion/revocation flows. The simulator cannot cover these.
- **Moderation operations:** name an owner, a response process, and an account-suspension procedure for the reports queue.
- **Product decisions deliberately not touched:** free-vs-paid (no billing code was added), and whether to add a health/medical disclaimer to the adopted Terms (the current text omits the one from the earlier draft; fitness apps often get 4.3/5.1.1 scrutiny without it).
- **Rename internals:** optionally rename the docker-compose Postgres credentials/volume. Left alone deliberately — it would break your running local database until you recreate it.

## Recently completed (2026-09-25, code-quality audit on `feature/code-quality-audit`)

- [x] Day-key consolidation: nine call sites each reimplemented "take the `YYYY-MM-DD` prefix of an ISO string" (or `toISOString().slice(0, 10)`) across `lib/dips.ts`, `lib/streak.ts`, `lib/weeklyRecap.ts`, `lib/exportData.ts`, `ai/localParser.ts`, `wearables/deviceSync.ts` (→ `deviceDayKey`), and inline in Feed/Log/Stats/DailySummary. All now route through `isoDayKey()` / `shortDate()` / `todayKey()` in `mobile/src/lib/dates.ts`; the local copies are deleted. `lib/dates.ts` is now the single place timezone and invalid-input behavior is decided.
- [x] `sumMacros()` extracted out of `DailySummary.load()`, so macro aggregation is a pure function testable without the network.
- [x] Component filename casing: `ui.tsx`, `chat.tsx`, `goals.tsx`, `benchmarks.tsx`, and `vitality.tsx` were the only lowercase files in `mobile/src/components/`. Renamed to `UI.tsx`, `Chat.tsx`, `Goals.tsx`, `Benchmarks.tsx`, `Vitality.tsx`, with all 21 consumer import paths updated. Conventions now documented in README → Conventions.
- [x] Comment/brace formatting fix in `api/src/modules/coach/routes.ts` (a block comment had been jammed onto the preceding closing brace).
- [x] Deliberately **not** refactored, flagged as risky for a later pass: `ClientDetailScreen` (1093), `StatsScreen` (937), `AccountScreen` (917), `api/src/modules/coach/routes.ts` (585), `api/src/lib/gemini.ts` (440). Also left the intentional mobile↔api duplication (parser mirrors, unit helpers) alone.
- [x] Verified green at both commits: 162 API tests + typecheck + Prettier, 112 mobile tests + typecheck + Prettier, iOS and Android Metro bundle exports. `main` untouched at `fb98d3f`; the work sits on `feature/code-quality-audit` as two commits (`8eb1f72` DRY, `40dcf49` casing) and is **not merged**.
- [x] `isoDayKey(null)` hazard fixed: `new Date(null)` is a *valid* Date at the epoch, so a null reaching the helper (e.g. an explicit JSON null from a native health bridge) silently produced `1970-01-01` instead of the caller's fallback, and the ingest endpoint's Zod schema (`/^\d{4}-\d{2}-\d{2}$/`) **accepts** that, so it would have persisted as a real timeline entry. All 10 `deviceDayKey()` call sites in `wearables/deviceSync.ts` are exposed to this because the native bridge types are `any`, so the `string | number` signature enforced nothing. Fixed with a one-line `if (value == null) return fallback` guard; behavior-preserving, since `undefined` already produced the fallback and `0` must still map to the epoch.
- [x] Added `mobile/src/lib/dates.test.ts` (24 tests, 112 → 136 mobile). Covers the two behaviors that are easy to get wrong now that every date window routes through one function: the key is a **UTC** calendar day, not the user's local day (offset normalization both directions), and a number is **milliseconds**, not seconds. Also pins the invalid-input fallbacks, year/leap boundaries, `shortDate` being a non-validating slice, and the deliberate `isoDayKey` vs `dayKeyInTz` contrast. Two mutations were confirmed to fail the suite (disabling the NaN fallback, and treating numbers as seconds) so the tests are not vacuous. Noted: `isoDayKey(null)` returns `1970-01-01` rather than the fallback, because `new Date(null)` is a valid Date at the epoch — documented as a hazard rather than fixed, since changing it would alter behavior for any caller passing an unvalidated value.
- [ ] Add `preview/_sim.png.tmp.*` to `.gitignore`. The rule only covers `preview/_sim.png`, so three temp blobs got committed to `main` in `1c41e8f` and are still tracked today; more accumulate as untracked noise on every simulator run.
- [x] `feature/code-quality-audit` reviewed and folded into `main`. Nine of its twelve commits were already on `main` in reworked form; the remainder are merged (`28c9f58` day-key centralization + `4bcaf61` date tests, with `main`'s stricter null-guard tests kept over the branch's weaker ones). Deliberately **not** taken from `1b67e44`: the CORS boot guard, which throws when `CORS_ORIGINS="*"` under `NODE_ENV=production` — native mobile clients send no `Origin` header, so the wildcard is harmless for this app, and adopting it would crash-loop the deployed API on any redeploy that hadn't set the variable. The accurate "this is not a security boundary" explanation was kept as a comment on `CORS_ORIGINS` instead.

## Recently completed (2026-09-24, micro-interaction verification pass)

- [x] Full micro-interaction audit: fixed Feed/Stats pull-to-refresh state (both now set `loading=true` on every reload so the kettlebell actually activates), corrected splash overshoot interpolation so the logo exceeds 1.0 before springing back, stabilized the undo-toast dismissal callback, and added real tab icons to the existing selection bounce. Greeting, skeletons, streak milestones, PR celebration, stack transitions, notebook empty states, and sound/haptic wiring remain implemented and pass code/unit verification.
- [ ] Real-device verification still required for audible pen scratch and haptic intensity/timing; iOS Simulator does not provide reliable haptic/audio feedback. The Freebuff simulator mirror is screenshot-only and cannot forward pull/tap gestures, so drag-to-refresh, focus transitions, toast timing, and confetti motion must be checked by interacting with the Simulator.app window directly. Start each pull from the top of Feed/Stats/Coach, drag downward past the threshold, and release.


- [x] Coach inactivity nudges now persist a per-client last-log timestamp and schedule only once for that inactivity episode. Focus refreshes, hot reloads, and repeated roster loads no longer stack duplicate five-second local notifications; a new client log starts a new episode. This was an existing bug in the original notification implementation (`b161612`), unrelated to the unit-preference branch work.


- [x] Per-user weight preference: onboarding now defaults to imperial (lb), converts entered body weight and height to canonical storage units, and Account Settings can switch lb/kg later. All stored workout weights, e1RM, and PR values remain canonical kg; conversion happens only at display/input boundaries so PR comparisons remain apples-to-apples and historical data does not accumulate rounding drift. Migration `0022_unit_default_imperial.sql` changes the database default to imperial; existing explicit metric users are preserved. Mobile/API typechecks and tests pass (162 API, 111 mobile).
- [x] Migration `0022_unit_default_imperial.sql` applied to the local database and verified: `schema_migrations` records it (applied 2026-09-25) and `users.unit_preference` defaults to `'imperial'`. Applying it to a production Supabase tenant still depends on that tenant existing.
- [ ] Walk the real iOS simulator coach flow end-to-end after the unit changes (coach roster/client detail and Account unit toggle), not just unit tests. Partly done 2026-09-25: the app now builds, installs, launches, and renders live API data on the simulator, and the coach roster endpoint was verified end-to-end over HTTP. The remaining part is clicking through the coach UI itself.


- [x] HYROX seed applied to the local DB: all 5 race stations confirmed queryable (Sled Push, Sled Pull, Farmers Carry, Sandbag Lunges, Burpee Broad Jumps + aliases); migrations 0019–0020 also caught up. Log "bbj 50ft" or "farmers walk 70lb" and it parses.
- [x] FreeBuff → Ticket RLS rename: migration `0021_rls_rename_ticket.sql` recreates every policy against new `ticket_user_id()`/`ticket_can_view()` helpers and drops the legacy `freebuff_*` functions (including the two latecomer policies on `user_ai_settings` and `goals` from migrations 0005/0006). Applied + verified live: login and timeline read paths flow through the new policies. Crypto AAD intentionally stays `freebuff:dek` (renaming would orphan encrypted secrets).
- [x] `mobile/eas.json` created: development/preview/production build profiles + submit config stub (Apple ascAppId / Google service account remain user-side TODOs inside the file).
- [x] Draft legal pages written in `docs/`: `PRIVACY_POLICY_DRAFT.md` (data categories taken from the actual schema, AI-on-device disclosure, coach sharing, deletion/export) and `TERMS_OF_USE_DRAFT.md` (health disclaimer, coach rules, acceptable use). Placeholders clearly marked: hosting URL + support email + governing law are user-side.
- [x] Draft store listing written in `docs/STORE_LISTING_DRAFT.md`: iOS name/subtitle/promo/description/keywords, App Review notes template, Play title/short description, Data Safety form answers derived from real flows, asset TODO list.
- [x] Full data-collection audit written in `docs/DATA_INVENTORY.md`: every data point across account/auth, wearable/health (per-provider metric lists, encryption), fitness/nutrition logs (per-input paths), coaching/moderation, and all storage/third-party locations. Privacy/Terms drafts now reference it and include Texas (TDPSA) rights + Texas governing law.

## Recently completed (engagement & polish pass, 2026-09-18)

- [x] One-tap repeat logging: "Log again" chips above the Log input bar prefill the input with your 3 most recent distinct workouts (14-day window, deduped, trimmed labels). `lib/logSuggestions.ts` (4 tests) + `RepeatChips.tsx` + `InputBar` draft prefill.
- [x] PR celebration: animated terracotta banner (fade + rise, auto-dismiss ~3s) fires with the success haptic the moment a confirmed log produces PRs. `PrCelebration.tsx`.
- [x] Progress story: every workout thread now opens with a narrative header — "Started / Latest / N improvements" plus per-session deltas (Weight up, Scaled up, Time down, More volume). Pure derivation in `lib/progression.ts` (5 tests), rendered by `ProgressStory.tsx` in `WorkoutThreadScreen`.
- [x] Weekly recap card: quiet "THIS WEEK" card under the DailySummary with workouts, active days, and PR count. Monday-anchored, UTC-safe, hidden on empty weeks (no guilt mechanics). `lib/weeklyRecap.ts` (3 tests) + `WeeklyRecapCard.tsx`.
- [x] Weekly digest mode: Feed collapses to this week's days, all folded, when enabled in Stats → Manage Navigation. Persisted via `lib/digestPreference.ts` (1 test) and wired through `PreferencesContext`.
- [x] HYROX station vocabulary: added missing race stations to the movement seed — Sled Pull, Farmers Carry, Sandbag Lunges, Burpee Broad Jumps — plus HYROX Wall Balls / Ski Erg entries and aliases ("bbj", "farmers walk"). Re-run `npm run seed` in `api/` to apply.
- [x] BYO AI key UI removed: Account Settings no longer shows the AI provider/key card; Log screen no longer gates voice/photo behind a key prompt. Text parsing runs on-device (Llama); server-side AI key can be configured via api env when voice/image support is wanted.
- [x] Code-quality pass: shared `errorMessage()` helper replaced 12 duplicated ternaries across screens and 5 in the API; Prettier ignores fixed (dist, Pods, bundle-validation); formatter now passes clean on both packages.
- [x] iOS simulator runbook established: native build works on Xcode 26.4 (Podfile pins fmt/glog/DoubleConversion to C++17), `expo-font` dependency fixed, Metro runs detached via `python3 .freebuff/metro_server.py` (port 8081).
- [x] Project committed to Git (new repo at Ticket/, initial commit `b161612`).

## Code / Production Blockers

- [x] Real push delivery (Expo Push): `expo-server-sdk` installed, `push_tokens` table (migration `0019`) + `POST /account/push-token` and `DELETE /account/push-token` endpoints, real `sendPush` via Expo's API (batched, receipt-checked, invalid-token cleanup), and mobile token registration wired into `RootNavigator` on permission grant. Covered by 8 new API tests (157 API total). **Sending live notifications requires an Expo project ID + access token in env — see item below.**
- [x] Stress card in Vitality: Garmin stress entries now parse through `fromTimeline` (score-only entries included), `StressCard` renders alongside sleep/HRV/macros/mood with sparkline, and stress participates in DailySummary dips. Covered by 4 new mobile tests (69 mobile total).
- [x] Recovery trend + e1RM charts: `fromTimeline` no longer drops score-only recovery entries (Whoop shape) — `hrvMs` is nullable and `summarizeHrv` handles null HRV; `LiftTrendChart` renders `/stats/strength` e1RM progression in the Lifts filter with the shared TrendChart style.
- [x] Equipment-change PR flag: `progression_events` gained `kind` + `detail` columns (migration `0020`); the PR engine extracts height tokens ("box jump 20in" → 24in") from raw movement text and records an `equipment_change` event when the height strictly increases. Surfaced in `/progressions` and the Stats upgrades list. Covered by 3 new tests.

- [x] Visual restyle to soft terracotta (Journal aesthetic, this pass): accent moved `#C0533A` → muted `#BC6B4F` across theme + preview mock; removed all 3px left accent bars (Feed entries, AI notes, Log chat, Ask answer card — now soft tint blocks); hard-bordered cards (client cards, ConnectWatchCard, WelcomeCard) switched to shadow cards; inactive client card softened to muted background. Verified: Prettier, typecheck, 63/63 mobile tests, live preview screenshots of every tab.
- [x] Notification preferences (Phase 4): `notification_prefs` JSONB on users (migration `0018`), `GET/PATCH /account/notification-prefs` with partial-patch merge onto defaults, and a "Notifications" card in Account Settings (check-in nudges toggle, weekly summary toggle, Off/Weekly/Daily frequency pills). Both client schedulers (`scheduleCoachNudges`, `scheduleWeeklySummary`) are gated by these prefs — frequency "off" silences everything. 9 new API tests; 149 API + 63 mobile passing.
- [x] Workout threading (Phase 3): new `workout_threads` table + `workouts.thread_id` (migration `0017`), signature-based fuzzy matching in `api/src/services/workoutThreads.ts` (movements + rep structure matched; weight/time/equipment deltas are variations of the same thread), `GET /workouts/threads/:threadId`, new `WorkoutThreadScreen`, and "History of this workout" links on Feed and client-journal workout cards. Covered by 8 pure-function matching tests; 140 API + 63 mobile tests passing.
- [x] Daily macro goals (Phase 2 of the journal overhaul): `macro_goals` JSONB column on users (migration `0016_macro_goals_mood.sql`), `PATCH /auth/profile` accepts them, MacrosCard shows "vs. goal" progress bars, DailySummary shows "cal vs goal" readout, and a "Set goal" editor sheet lives in Stats → Vitality. Verified by 132 API + 63 mobile tests passing.
- [x] Mood/energy parsing (Phase 2): both structured parsers detect mood statements on a keyword scale, `saveNote` persists a chartable `mood` timeline entry, MoodCard + mood dips render in Vitality and the daily summary. Covered by parser and dips tests.
- [ ] Create and verify signed iOS and Android release builds. `npm run bundle` only validates Metro exports; it is not an IPA/AAB build.
- [ ] Add EAS build profiles (`eas.json`) **— created (dev/preview/production + submit stub)**; remaining: Expo account, `eas init`, and credential setup (`eas credentials`) when building store artifacts. Alternative path: document equivalent Xcode/Gradle release signing, including iOS provisioning and the Android upload keystore.
- [ ] Test `react-native-health`, Health Connect, `llama.rn`, notifications, biometrics, image upload, and offline queues on physical devices. **Known limitation to check while doing this:** in `wearables/deviceSync.ts`, a wearable sample whose date field is missing (`undefined`) falls back to *today's* key rather than being skipped, so a malformed sample is silently attributed to the current day and can mask a real data-attribution problem. An explicit `null` is now handled correctly (it hits the fallback instead of producing 1970-01-01); only the `undefined` case remains, and changing it to skip the sample is a product decision, not a bug fix.
- [x] ~~Run every migration and seed against the final production/staging database~~ **Migrations 0001–0018 verified against a live database** (local Docker Postgres, 2026-09-17): all applied cleanly, seed works, and the Phase 1–4 paths were exercised end-to-end via the running API (macro goals PATCH/GET round-trip, mood entry persisted from saveNote, workout threading matched same-structure sessions into one thread + thread history endpoint, notification prefs merge semantics + validation). Production DB verification with the user's Supabase credentials still pending — the configured DATABASE_URL tenant remains invalid.
- [ ] Activate production email — **code is fully ready, you need a Resend account**. Steps: sign up at resend.com → API Keys → create a key → Domains → verify your domain (add DNS records) → set 3 env vars in production: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY=re_...`, `EMAIL_FROM=Ticket <no-reply@yourdomain.com>`. Full instructions in `docs/EMAIL_SETUP.md`. Test with `npx tsx scripts/test-email.ts you@email.com`. (`console` mode is dev-only.)
- [ ] Provide a real per-user AI provider key for an end-to-end cloud AI trace. Without one, `/ai/query` correctly returns `NO_AI_KEY`; no server-key fallback is used.
- [ ] Configure Supabase Storage and verify avatar-object deletion when an account is deleted. **Code path is now implemented:** account deletion removes `<userId>.jpg` from the configured bucket before deleting the user and fails clearly if storage is misconfigured. External bucket setup and production verification remain required.
- [ ] Connect moderation reports to a monitored queue with an owner, response process, and account-suspension procedure.
- [x] Replace the explicit “Feed coming soon” screen with a complete feed experience — done: Feed is now a real cross-day activity timeline with category filters (training / nutrition / recovery), collapsible day sections, and skeleton loading. It can also be hidden entirely via Account → Manage Navigation.
- [ ] Verify production backups, monitoring, CORS, rate limits, error reporting, and secret management.
- [ ] Finish the FreeBuff → Ticket rename internals: **code-side done** (migration `0021`, applied locally) — remaining: apply to the production/staging DB at deploy time, and optionally rename docker-compose Postgres credentials/volume (requires DB recreation). The crypto AAD in `api/src/lib/secretBox.ts` must stay `freebuff:dek` (renaming invalidates all previously encrypted data).
- [ ] Remove the dev sign-in shortcuts before any TestFlight/Play build: `mobile/src/auth/devBypass.ts` now has `DEV_AUTH_BYPASS = false` and a `DEV_AUTO_LOGIN` constant set to the seeded `coach@ticket.app` / `password123` demo credentials, which auto-sign-in on cold start (added 2026-09-24 — the iOS simulator cannot type into the sign-in screen, so this is how the simulator runs as coach for end-to-end testing). Set `DEV_AUTO_LOGIN = null` for release and keep `DEV_AUTH_BYPASS = false` (the old fake-athlete bypass sent unauthenticated requests that 401).

## Health & Compliance

Ticket can process workouts, PRs, body metrics, nutrition, sleep, HRV, heart rate, activity, wearable tokens, profile photos, and coach notes. Before release:

- [ ] Publish a Privacy Policy describing every collected category, purpose, retention period, deletion process, AI/wearable providers, and sharing with coaches. **Final text adopted in `docs/PRIVACY_POLICY.md`** (Texas jurisdiction, TDPSA rights, in-app deletion statement) — remaining: host at a public HTTPS URL, set `PRIVACY_POLICY_URL` + `SUPPORT_EMAIL` in `mobile/src/legal.ts`.
- [ ] Publish Terms of Use with the health/medical disclaimer, acceptable-use rules, coach/client sharing rules, and account-deletion terms. **Final text adopted in `docs/TERMS_OF_SERVICE.md`** (Texas jurisdiction) — remaining: host at a public HTTPS URL, set `TERMS_URL` in `mobile/src/legal.ts`. Note: the adopted Terms do not include the earlier draft's health/medical disclaimer section — consider whether to add one before submission (fitness apps often get 4.3/5.1.1 scrutiny without it).
- [ ] Publish real legal pages and replace placeholders in `mobile/src/legal.ts`. **Code side is done — you need to host the pages.** Steps: (1) Write a Privacy Policy covering collected data, purpose, retention, deletion, AI/wearable providers, coach sharing → host at a public HTTPS URL. (2) Write Terms of Use with health disclaimer, acceptable use, sharing rules, deletion terms → host at a public HTTPS URL. (3) Set up a monitored support email. (4) Replace the 3 constants in `mobile/src/legal.ts`. Apple will reject the app if these link to 404s.
- [ ] Complete Apple App Privacy nutrition labels and Google Data Safety answers from actual production behavior.
- [x] Confirm HealthKit/Health Connect permission text matches the actual reads and writes. Verified in code and iOS/Android bundle exports: Ticket only reads device health data, and the inaccurate Apple Health write declaration was removed. Physical-device permission testing is still covered by the separate device-testing item.
- [x] Show the athlete exactly what a coach can see before creating a link, including workout logs, PRs, goals, macros, recovery metrics, and shared notes; passwords, AI keys, and private settings are explicitly excluded. Verified by mobile typecheck and iOS/Android bundle exports.
- [ ] Test revocation, blocking, and deletion in both directions: deleting a client removes coach access while retaining no client-owned data; deleting a coach removes the relationship while preserving the client's own records.
- [ ] Verify wearable-token revocation, health-data deletion, export behavior, and account deletion on real production-like data.

## Email delivery status

The email verification system is **code-complete**. `api/src/services/mailer.ts` fully implements both `console` (dev) and `resend` (production) providers. The template includes a 6-digit code, expiry notice, and basic branding. `docs/EMAIL_SETUP.md` has full activation steps. The only remaining work is yours: sign up for Resend, verify a domain, and set the 3 env vars.

## Payments

No payment, subscription, StoreKit, Google Play Billing, Stripe, or RevenueCat implementation is currently present. The first release should remain free unless billing is intentionally added. If premium digital app features are introduced, use Apple In-App Purchase and Google Play Billing. A separate real-world coaching service may be treated differently, but must not be used to bypass store billing for digital app functionality.

## Apple Checklist

- [ ] Active Apple Developer Program membership, Bundle ID `app.ticket.mobile`, and signing team configured.
- [ ] Create the App Store Connect app record, choose category/language, and set pricing and availability.
- [ ] Complete App Privacy, age rating, export-compliance questions, and HealthKit-related declarations.
- [ ] Publish the Privacy Policy, Terms, and Support URLs and verify them from a mobile browser.
- [ ] Upload final iPhone screenshots and store copy; add App Review Notes with tested athlete and coach credentials and the steps for verification, coach linking, AI, health permissions, and deletion.
- [ ] Upload a TestFlight build, test it on physical iPhones, and submit the exact tested build.

## Google Play Checklist

- [ ] Active Google Play Developer account, verified developer identity, package `app.ticket.mobile`, and Play App Signing configured.
- [ ] Create the app record and complete the store listing, category, contact details, content rating, target-SDK requirements, and pricing/availability.
- [ ] Complete the Data Safety form and any Health Connect declarations from actual production data flows.
- [ ] Publish and verify Privacy Policy, Terms, and Support URLs.
- [ ] Prepare the app icon, feature graphic, phone screenshots, short description, and full description.
- [ ] Upload a signed AAB to internal testing, test on physical Android devices, resolve review issues, then promote the tested artifact to production.

## Missing Assets

The repository currently does not contain final store image assets or an EAS configuration. Before submission, provide:

- [ ] Final high-resolution app icon, iOS icon configuration, and Android adaptive icon.
- [ ] Splash artwork/configuration.
- [ ] App Store iPhone screenshots.
- [ ] Google Play phone screenshots and feature graphic.
- [ ] Final store title, subtitle/short description, full description, keywords, category, support URL, and release notes. **Copy drafted in `docs/STORE_LISTING_DRAFT.md`** (iOS + Play + review notes + Data Safety answers) — review/adapt, then paste into the store consoles.
- [ ] Apple Developer account, App Store Connect access, Google Play Developer account, signing credentials, APNs/FCM credentials if push notifications ship, and an EAS project if EAS is used.
- [ ] Push delivery needs real credentials to send live notifications: add `EXPO_ACCESS_TOKEN` (expo.dev → Access Tokens) and `EXPO_PROJECT_ID` (from `eas init` or the project page on expo.dev) to the API env. Until then `sendPush` no-ops safely with a log line.

## Local dev stack (intentionally running until launch)

**Palette note (2026-09-17):** category color-coding (navy/gold/rust annotation bars, per-type vitality card colors) was removed per the Apple Journal minimal design mandate. The UI now uses a single restrained rust accent for all annotations, icons, sparklines, and progress bars; neutrals everywhere else. The `colors.navy`/`colors.gold` theme tokens remain defined for legacy/preview use but no screen references them.

The Ticket API runs persistently via `launchctl submit -l ticket-api-dev` on port 4000 (`/health` → `{"ok":true}`) against local Docker Postgres (`api/docker-compose.yml`, container `api-postgres-1`, db `freebuff`/`freebuff`). Migrations 0001–0018 applied; demo accounts `coach@ticket.app` / `athlete@ticket.app` (password123). To restart after a reboot: start Docker Desktop, `cd api && docker compose up -d`, then `launchctl submit -l ticket-api-dev -- /bin/sh -c "cd "$PWD/api" && export PATH=/opt/homebrew/bin:\$PATH && exec node node_modules/tsx/dist/cli.mjs src/server.ts"`. To remove: `launchctl remove ticket-api-dev && docker compose down`. Note `api/.env` points at the local DB (original Supabase config backed up at `api/.env.pre-local-backup`) — restore it before deploying.

## Recommended Order

1. Decide the free-vs-paid product model and the exact health/coach data-sharing scope.
2. Publish and review the Privacy Policy, Terms, and Support destination; replace `mobile/src/legal.ts`.
3. Configure production email, database, storage, AI/wearable providers, moderation operations, backups, and monitoring.
4. Add final icons/splash assets and configure EAS or native release signing.
5. Build native iOS and Android artifacts and test all permissions and deletion flows on physical devices.
6. Create App Store Connect and Play Console records, complete privacy/data-safety/age/content forms, and prepare store copy/screenshots.
7. Run TestFlight and Play internal testing with clean and seeded demo accounts; fix all release issues.
8. Upload the tested builds, add review notes, verify every URL, and submit.

The seeded review accounts are `coach@ticket.app` and `athlete@ticket.app` with password `password123`, but they must be recreated and verified in the actual review environment before being supplied to reviewers. Never rely on local seed data for a production submission.

## Branch `feature/micro-interactions` (not merged; review before adopting)

- [x] Micro-interaction polish pass on branch `feature/micro-interactions` (2026-09-24): splash logo bounce; skeleton cards in place of the `LoadingState` spinner; time-of-day greeting + client-derived streak badge on Log; set-logged haptics with a distinct PR pattern; auto-focusing input prefilled with the last set; “Logged … · Undo” toast (backed by a new `DELETE /timeline/:id` route — undo deletes the entry and cascades its workout/macros, but PR records and progression events are intentionally kept); confetti + checkmark PR banner; kettlebell pull-to-refresh overlay on Feed/Stats/Coach; tab micro-bounce; slide-from-right page transitions; illustrated notebook empty states (Caveat font via `@expo-google-fonts/caveat`); opt-in pen-scratch sound (default off, synthesized WAV, no binary asset).
- [ ] Kettlebell pull-to-refresh only animates while the refresh is running, not during the pull gesture itself. A true pull-follow animation needs a custom ScrollView/`RefreshControl` wrapper (or reanimated) — polish follow-up.
- [ ] The logging streak is derived client-side from timeline day keys (no server-side streak state), so it counts days with *any* entry and resets on devices with skewed clocks. A server-computed streak is a later feature.
- [ ] The undo toast depends on the new `DELETE /timeline/:id` API route — both halves ship on this branch, so the feature only works once the branch (or its backend part) is deployed.
- [ ] Undo only covers entries saved in this session. Historical entries still have no delete UI beyond client/block moderation flows.

- [x] Fixed “New back squat PR 6x3 130lbs” parse failure (2026-09-25): a deterministic strength fast path (`mobile/src/ai/strengthFastPath.ts` + `api/src/services/strengthFastPath.ts`, mirrored, same tests) parses “movement AxB weight” lines — including PR words anywhere in the sentence, `lb/lbs/kg/kgs` suffixes, and `x`/`×` notation — before any model call, so a 1B on-device model is never asked to do it. The local and Gemini prompts also gained explicit rules for sets×reps, unit suffixes, and PR-as-context. All five reported cases verified end-to-end against the live API (correct movement, 6×3 @ 58.967 kg, “PR” note on 1–4, none on the control).
- [ ] The fast path intentionally defers anything with dates, multiple movements, or leftover numbers to the model/server AI (e.g. “Deadlift 5x5 225 then row 3x10 185”, “back squat 130lbs yesterday”) — those still depend on model quality.

## Standing instruction

Whenever a known limitation, bug, missing feature, or other “still needs to be done” item is found or created while working on this app, add it to this file instead of documenting it only in a response. Keep entries short and specific, sorted into the existing sections.

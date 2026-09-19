> **DRAFT store copy.** Text-only — screenshots/icons are separate assets (still
> needed; see TODO.md). Fill the bracketed items before submission. Apple limits:
> name 30 chars, subtitle 30, promo 170, description 4000, keywords 100.

# App Store (iOS)

**Name:** Ticket — Training Journal
**Subtitle:** Log workouts, PRs & macros
**Category:** Health & Fitness · **Age rating:** 4+ (no mature content, no gambling, unrestricted web access: none)
**Price:** Free

**Promotional text (170 max):**

> The calm training journal. Log anything — workouts, meals, how you feel — and Ticket threads your history, spots your PRs, and keeps the noise out.

**Description:**

> Ticket is a training journal that stays out of your way.
>
> LOG ANYTHING, EFFORTLESSLY
> Type it, say it, or photograph it — a whiteboard WOD, a meal, how you slept. Ticket files it on the right day and pulls out the numbers that matter.
>
> SMART PROGRESSION TRACKING
> Log "back squat 5x5 225" and next month's "back squat 5x5 235" and Ticket knows they're the same journey. It threads related workouts together, so your progress story — weight up, time down, movements scaled up — is one tap away. New PRs are spotted and flagged automatically.
>
> BUILT FOR FUNCTIONAL FITNESS
> First-class support for CrossFit and HYROX: benchmark WODs, sled pushes, wall balls, farmers carries — every movement logs, threads, and PRs like a barbell lift.
>
> NUTRITION WITHOUT SPREADSHEETS
> Screenshot your MyFitnessPal day and Ticket reads your calories and macros, tracking them against your goals.
>
> YOUR RECOVERY, IN CONTEXT
> Connect Apple Health, Garmin, or Whoop and your sleep, recovery, and stress sit quietly alongside your training — so you can see why a session felt the way it did.
>
> CALM BY DESIGN
> A clean, warm journal — no leaderboards, no guilt streaks, no red badges. All notification controls live in your settings, tuned to keep training a habit you enjoy.
>
> PRIVATE BY DEFAULT
> Your journal text is parsed on your device. Export or delete all of your data at any time, in the app.

**Keywords (100 max):**

> workout journal,fitness tracker,crossfit,hyrox,training log,wod,macro tracker,prs,strength,gym log

**App Review notes (paste into ASC):**

> Demo athlete account: [EMAIL] / [PASSWORD] (recreate in the review environment; do not rely on local seed data.)
> Demo coach account: [EMAIL] / [PASSWORD]
>
> To test: 1) Log a workout by typing "back squat 5x5 225" in the input bar — it parses on-device and appears in the journal. 2) Open Stats for charts and PR history. 3) Ask "how's my sleep this week?" in the Ask tab. 4) Connect a coach via Settings using a coach invite code from the coach account. 5) Health data requires granting HealthKit permission on the prompt. 6) Delete account: Settings → Account → Data & Privacy → Delete Account.

# Google Play

**Title:** Ticket — Training Journal (30 max ✓)
**Short description (80 max):**

> The calm fitness journal. Log workouts, macros & PRs — progress, tracked for you.

**Full description:** reuse the iOS description above.

**Category:** Health & Fitness · **Content rating:** complete IARC questionnaire honestly (health/fitness, no user-generated public content, no ads) — expect Everyone.

**Data Safety form answers (from actual flows):**

- Data collected: email, name, profile photo (optional), fitness/workout data, health & fitness data (sleep/HRV/stress via connected services), user journal text/voice/images, coach relationship data.
- Collected in / transmitted off device: yes — to your account for journaling; encrypted in transit.
- You can request data deletion: yes — in-app account deletion (Settings → Account → Data & Privacy).
- Data shared with third parties: AI processor (voice/photo parsing, no training on your data), wearable providers (OAuth you initiate), push delivery (Expo) if notifications enabled. No selling, no ads.
- Health Connect declarations: read-only — sleep, steps, active calories, heart rate, resting heart rate (matches AndroidManifest permissions).

**Feature graphic:** 1024×500 — TODO (design asset).
**Screenshots:** phone — TODO (design asset; take from the simulator: Log, Stats charts, a workout thread, Ask, Coach roster).

# Both stores — before you can submit

1. Apple Developer Program ($99/yr) + Google Play Developer ($25 once) accounts — [TODO: yours]
2. Hosted Privacy Policy + Terms (see docs/*_DRAFT.md) + support email — [TODO: yours]
3. App icon (1024×1024 master; adaptive icon for Android) + splash — [TODO: design]
4. `EXPO_ACCESS_TOKEN` + `EXPO_PROJECT_ID` in the API env for real push delivery — [TODO: yours]

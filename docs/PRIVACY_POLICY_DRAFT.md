> **DRAFT — review carefully (and ideally with a lawyer) before hosting.**
> Host at a public HTTPS URL, then replace the constants in `mobile/src/legal.ts`
> (`PRIVACY_POLICY_URL`, `TERMS_URL`, `SUPPORT_EMAIL`). Apple rejects apps whose
> legal links 404. Data categories are sourced from `docs/DATA_INVENTORY.md`
> (a full audit of migrations 0001–0021) — update both if the schema changes.

# Ticket Privacy Policy (DRAFT)

**Last updated: September 18, 2026**

Ticket ("we", "the app") helps you journal your training, nutrition, and recovery. This policy explains what data we collect, why, how long we keep it, and how to delete it.

## Data we collect

**Account data** — email address, display name, optional profile photo, hashed password. Used to create and secure your account.

**Training & journal data** — workout logs (movements, weights, reps, times), personal records, goals, and free-text/voice/photo journal entries you choose to log. Used to provide the journal, progress threading, and PR detection.

**Nutrition data** — macros and calories you log, including data parsed from MyFitnessPal screenshots you upload. Used to track intake against your goals.

**Health & wearable data** — sleep, recovery, stress, heart rate/HRV, and activity data pulled from services you explicitly connect (Apple Health, Health Connect, Garmin, Whoop). OAuth tokens for those services are stored encrypted and used only to sync the data you authorized.

**Coach relationship data** — if you connect with a coach via their invite code, that coach can view your training logs, PRs, goals, macros, and recovery metrics. Coaches can never view your passwords, AI provider keys, or private settings. You can remove the link at any time.

**Device data** — push notification tokens, if you enable notifications.

## AI processing

Journal text is parsed **on your device** by an on-device language model. Voice and photo logging, when enabled, are processed server-side by an AI provider (Google Gemini) under a data-processing agreement, solely to structure your entry. We do not train models on your data.

## What we never do

- We do not sell your data.
- We do not share your identifiable health data with advertisers.
- We do not read your health data until you explicitly grant permission on your device.

## Retention

Your data is retained while your account is active. You can export or delete it at any time (see below). Backups age out within 35 days.

## Your rights

- **Export**: Settings → Account → Data & Privacy → "Download my data" (JSON/CSV).
- **Delete**: Settings → Account → Data & Privacy → "Delete account" permanently erases your account, training logs, macros, health metrics, wearable tokens, and profile photos, and disconnects any coach relationship. Deletion is immediate and irreversible.
- **Disconnect wearables**: either in-app or via the provider (e.g., Garmin/Whoop account settings); revoking removes our access token.
- **Coach access**: remove a coach link and their access ends immediately.

## Contact

Support: **SUPPORT_EMAIL_PLACEHOLDER** <!-- set before hosting -->

## Your Texas privacy rights

Ticket operates from Texas, United States. Under the Texas Data Privacy and
Security Act (TDPSA), you have the right to: confirm whether we process your
data and access it; correct inaccurate data; delete your data (available
in-app via Settings → Account → Data & Privacy); obtain a portable copy of
your data (in-app JSON/CSV export); and opt out of targeted advertising (we
do none — see "What we never do"). You may appeal any rights-request denial
by contacting the support address above; if we are operating as a small
business exempt under TDPSA revenue thresholds, this section describes our
practices voluntarily. We do not sell personal data and do not process
sensitive data (as defined by TDPSA) for targeted advertising.

## Health & wearable data

Health metrics from connected services (Apple Health, Health Connect, Garmin,
Whoop) are shown alongside your training. OAuth tokens for those services and
the health payloads themselves are encrypted at rest. Ticket is **not a
medical device**; health data is displayed for informational purposes only.
See `docs/DATA_INVENTORY.md` section 2 for the exact metric list per provider.

## Changes

We'll notify users of material changes in-app before they take effect.

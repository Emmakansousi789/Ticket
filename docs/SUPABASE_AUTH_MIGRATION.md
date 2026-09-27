# Supabase Auth migration

Replaces the hand-rolled JWT system (`api/src/services/jwt.ts`, `auth.ts`,
`verification.ts`, `lib/password.ts` — all deleted) with Supabase Auth, while
keeping the Fastify API on Render for now.

**Status: code complete and green on branch `supabase-auth`. Not deployed.**
`main` is untouched and still runs the old auth system, so Render keeps working
as a fallback.

## What changed

Supabase Auth now owns passwords, email confirmation, and token issuance. The
API verifies Supabase access tokens and resolves them to an existing app user.

The load-bearing decision: **the app's `users.id` is still the primary key.**
Supabase's `auth.users` uuid is stored alongside it in a new nullable
`auth_user_id` column, and `requireAuth` maps between them. That is why none of
the 25 tables, their foreign keys, or their RLS policies needed changing — a
migration that re-keyed them would have been a much larger and riskier job.

Sign-in resolves in three steps (`resolveLocalUser`):

1. match on `auth_user_id` — steady state
2. fall back to email, then link and persist — one-time upgrade for accounts
   that predate Supabase, so nobody is locked out on first sign-in
3. no local row → reject. A Supabase identity with no profile is _not_
   auto-provisioned, because that would skip the terms-acceptance and
   coach-linking steps that live in our signup route.

## Cutover steps

### 1. Supabase dashboard — enable email sign-in

Authentication → Sign In / Up → Email.

- **Enable email provider**: on
- **Confirm email**: on (this is what makes verification work at all)
- Turn **off** "Allow signups" only if you want a closed beta — your choice

If you want to send real email, configure SMTP under Authentication → SMTP.
Supabase's built-in SMTP is rate-limited to a handful of messages per hour,
which is fine for the two demo accounts and not fine for tester signups.

### 2. Render — add the service-role key

Settings → Environment. Both are already set if avatars work:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` ← **the `service_role` key, not `anon`**

The service-role key bypasses row-level security. It must stay server-side.
Never ship it in the app bundle or commit it.

### 3. Apply the migration

The new migration is `api/migrations/0023_supabase_auth_link.sql`. It adds the
column and the partial unique index, and makes `password_hash` nullable.

Run the same workflow used for the earlier migrations
(`.github/workflows/prod-migrate.yml`).

### 4. Seed the demo accounts

`npm run seed` now creates a Supabase identity _and_ a local row for
`coach@ticket.app` and `athlete@ticket.app`, both confirmed so they sign in
with no verification step. Re-running reconciles rather than fails, which
matters because a partial seed from the previous system is the normal case.

## What to check afterwards

- Sign in as `coach@ticket.app` / `password123` — the account predates
  Supabase, so this exercises the email-link-and-persist path (step 2 above).
  That path is the one most likely to have a bug.
- Sign up with a fresh address and confirm the verification email arrives.
- Confirm `users.email_verified` flips to true after verifying.

## Known gaps, stated plainly

- **Role is read from `app_metadata` first, `user_metadata` second.**
  `user_metadata` is user-writable in Supabase by default, so a role found
  _only_ there is not trustworthy. `setRole` writes the authoritative copy to
  `app_metadata` on signup, and signup is the only way to obtain an account —
  but if you ever add an admin path that creates users directly, it must call
  `setRole` too.
- **`getAuthUserByEmail` pages through `listUsers`.** Correct but not a hot
  path; only signup and seeding use it. It would be a `getUserByEmail` if
  Supabase exposed one.
- **The `verification_codes` table is still there** and still deleted from on
  account deletion. It is dead weight now, but dropping it in the same
  migration would have broken that route. Retire it separately.
- **Refresh rotation is now Supabase's**, including reuse detection. The
  mobile client is unchanged because `/auth/refresh` keeps its contract.
- `/auth/verify` tries the `email` OTP type and then `signup`. A project
  configured for magic-link templates needs the second branch; both are
  implemented, but only a real send proves which one fires.

## What this did not do

Render still hosts the API. Eliminating it means moving the Fastify app into
Supabase Edge Functions — see the branch's sibling plan. That is a separate
piece of work with its own hard parts (`sharp` has no Deno equivalent, and
in-memory state in the Garmin OAuth flow and the rate limiter does not survive
per-invocation isolation).

-- Multi-step signup + role-based onboarding.
--
-- Adds the identity/profile fields collected across the signup form (first +
-- last name, phone, newsletter opt-in, ToS agreement timestamp) and the
-- onboarding "metrics" step (initial height/weight, optional coaching details).
-- Role (personal|coach) and password_hash already exist on `users`; initial
-- PRs/goals are separate rows in the existing `goals` table, created by the
-- /onboarding route, and coach linkage lives in `coach_client_links`.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS first_name varchar(80),
  ADD COLUMN IF NOT EXISTS last_name varchar(80),
  ADD COLUMN IF NOT EXISTS phone varchar(40),
  ADD COLUMN IF NOT EXISTS newsletter_opt_in boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS terms_agreed_at timestamptz,
  ADD COLUMN IF NOT EXISTS height_cm real,
  ADD COLUMN IF NOT EXISTS weight_kg real,
  ADD COLUMN IF NOT EXISTS coaching_details text;

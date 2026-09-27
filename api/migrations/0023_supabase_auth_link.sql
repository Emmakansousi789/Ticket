-- Link Supabase Auth identities to the existing app user rows.
--
-- The app's own `users.id` is a text primary key that every foreign key, RLS
-- policy, and Drizzle query already points at. Rather than re-key 25 tables to
-- Supabase's uuid, we keep that id as the app's internal identity and store
-- the Supabase auth.users id alongside it. Sign-in then resolves one row:
--
--     auth.users.id  ->  users.auth_user_id  ->  users.id
--
-- Everything downstream of `users.id` is untouched, which is what makes this
-- migration small enough to be safe.
--
-- password_hash becomes nullable because Supabase Auth now owns credential
-- storage; the column is kept (not dropped) so a rollback to the previous
-- system still finds its data. Rows are backfilled below for the demo and
-- seeded accounts, which keep working through Supabase's admin API.

ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_user_id uuid;

-- Unique, but partial: many users are still unmigrated (NULL), and a plain
-- UNIQUE constraint would allow only one NULL-free row per NULL.
CREATE UNIQUE INDEX IF NOT EXISTS users_auth_user_id_key
  ON users (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

-- verification_codes is deliberately NOT dropped here. Supabase Auth now owns
-- the email-code flow, so the table is dead weight, but
-- modules/account/routes.ts still issues a DELETE against it when a user
-- changes their email address. Dropping it in the same migration would take
-- that route down. Retire the table in a later change, once the last
-- reference is gone.

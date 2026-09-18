-- Signup email verification: require a 6-digit confirmation code before an
-- account can sign in or receive tokens.
--
-- `verification_codes` is an auth table queried outside a tenant context
-- (before the user is authenticated), so like users/refresh_tokens it is NOT
-- covered by Row-Level Security. It is protected instead by the HMAC-hashed
-- code (see services/verification.ts), expiry, attempt limits, and per-IP
-- rate limits on the /auth/verify + /auth/resend-code routes.

-- Flag on the account; tokens are only issued once this is true.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS verification_codes (
  id text PRIMARY KEY,
  email varchar(320) NOT NULL,
  code_hash text NOT NULL,
  purpose varchar(40) NOT NULL DEFAULT 'email_verify',
  attempt_count integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS verification_codes_email_idx
  ON verification_codes (email, purpose, created_at DESC);

-- BYO-AI-key: each user supplies their own AI provider key, stored encrypted
-- at rest (AES-256-GCM, see lib/crypto.ts). Row presence == "a key is on file";
-- the raw key is never returned by any endpoint.
--
-- This is strictly single-tenant: a coach can view a client's workouts/macros/
-- wearable data, but NEVER their AI key. It is protected by RLS with a
-- user-only policy (no freebuff_can_view), unlike the analytics tables.

DO $$
BEGIN
  CREATE TYPE ai_provider AS ENUM ('gemini', 'openai', 'anthropic');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS user_ai_settings (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  ai_provider ai_provider NOT NULL,
  ai_api_key_encrypted text NOT NULL,
  ai_key_added_at timestamptz NOT NULL DEFAULT now(),
  ai_key_last_verified_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE user_ai_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_ai_settings_tenant ON user_ai_settings;
CREATE POLICY user_ai_settings_tenant ON user_ai_settings
  USING (user_id = freebuff_user_id())
  WITH CHECK (user_id = freebuff_user_id());

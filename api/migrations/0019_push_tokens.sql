-- Push notification tokens (Expo Push). One row per device; a user may sign in
-- on several devices. Tokens are Expo push tokens (ExponentPushToken[...]) —
-- delivery goes through Expo's push service, so no FCM/APNs keys are needed
-- server-side beyond an Expo access token for rate-limit headroom.

ALTER TABLE users ADD COLUMN IF NOT EXISTS push_tokens jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Health/wearable data consent (App Store / Play privacy compliance).
-- Recorded when the user accepts the health permission disclosure before any
-- wearable or health metric is captured.
ALTER TABLE users ADD COLUMN IF NOT EXISTS health_consent_agreed_at timestamptz;

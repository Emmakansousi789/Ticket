-- Per-user notification preferences. Null = app defaults (nudges on,
-- weekly summary on, frequency "weekly"). All proactive notification
-- controls live here so users can prevent notification burnout.
ALTER TABLE users ADD COLUMN IF NOT EXISTS notification_prefs jsonb;

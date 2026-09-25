-- Default to pounds (imperial) when a user has no stored unit preference.
-- New signups, and anyone who skips the onboarding question, get lbs unless
-- they explicitly pick kg. Existing rows keep whatever they chose.
-- Storage stays canonical kg everywhere; this only affects the default.
ALTER TABLE users ALTER COLUMN unit_preference SET DEFAULT 'imperial';

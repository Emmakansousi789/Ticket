-- Permanent coach invite codes: one code per coach, no expiry.
-- A NULL expires_at means the code never expires (see services/coachLink.ts).
ALTER TABLE coach_codes ALTER COLUMN expires_at DROP NOT NULL;

-- Optional profile photo: a URL to the user's avatar image (athletes + coaches).
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url text;

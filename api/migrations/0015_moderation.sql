-- User-generated content safety controls for shared coach/client surfaces.
CREATE TABLE IF NOT EXISTS moderation_reports (
  id text PRIMARY KEY,
  reporter_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id text REFERENCES users(id) ON DELETE SET NULL,
  content_type varchar(40) NOT NULL,
  content_id text,
  reason varchar(80) NOT NULL,
  details text,
  status varchar(20) NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moderation_reports_status_idx
  ON moderation_reports (status, created_at);
CREATE INDEX IF NOT EXISTS moderation_reports_reporter_idx
  ON moderation_reports (reporter_id, created_at);

CREATE TABLE IF NOT EXISTS user_blocks (
  id text PRIMARY KEY,
  blocker_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_blocks_not_self CHECK (blocker_id <> blocked_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS user_blocks_pair_idx
  ON user_blocks (blocker_id, blocked_id);
CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx
  ON user_blocks (blocked_id, created_at);

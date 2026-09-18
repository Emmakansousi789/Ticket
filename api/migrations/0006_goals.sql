-- Goals: users set targets (lift numbers, benchmark WOD times, race times,
-- body comp, or custom) and the goal engine auto-syncs current_value from
-- matching logs (see src/services/goals.ts).
--
-- Tenant table like timeline/prs: RLS allows the owner, and a linked coach
-- can read a client's goals via freebuff_can_view() (migration 0003).

DO $$
BEGIN
  CREATE TYPE goal_type AS ENUM ('lift', 'benchmark_wod', 'race_time', 'body_comp', 'custom');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE goal_status AS ENUM ('active', 'achieved', 'abandoned');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS goals (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type goal_type NOT NULL,
  name varchar(200) NOT NULL,
  target_value real NOT NULL,
  target_unit varchar(40) NOT NULL,
  current_value real,
  deadline date,
  status goal_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS goals_user_status_idx ON goals (user_id, status);

ALTER TABLE goals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS goals_tenant ON goals;
CREATE POLICY goals_tenant ON goals
  USING (freebuff_can_view(user_id))
  WITH CHECK (user_id = freebuff_user_id());

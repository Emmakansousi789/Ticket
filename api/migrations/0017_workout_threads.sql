-- Workout threads: group logs of the same core workout over time, even when
-- weight, time, or equipment variables change (e.g. box jump 20" -> 24").
-- The thread stores the movement/rep signature used for matching; workouts
-- reference the thread they belong to.

CREATE TABLE IF NOT EXISTS workout_threads (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name varchar(200) NOT NULL,
  signature jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workout_threads_user_idx ON workout_threads(user_id, created_at);

ALTER TABLE workouts ADD COLUMN IF NOT EXISTS thread_id text REFERENCES workout_threads(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS workouts_thread_idx ON workouts(thread_id, completed_at);

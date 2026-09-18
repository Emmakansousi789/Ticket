-- Named benchmark tracking: reference data (CrossFit girl/hero WODs, lifts,
-- HYROX, races) plus optional benchmark tagging on each workout log.
--
-- `benchmarks` is reference data like `movements` — not user-specific, so it is
-- NOT Row-Level Security'd. `workouts.benchmark_id` is tenant data and stays
-- covered by the existing `workouts_tenant` RLS policy (migration 0003).

DO $$
BEGIN
  CREATE TYPE benchmark_category AS ENUM ('girl_wod', 'hero_wod', 'lift', 'hyrox', 'race', 'custom');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE benchmark_scoring AS ENUM ('time', 'weight', 'reps', 'rounds');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS benchmarks (
  id text PRIMARY KEY,
  name varchar(120) NOT NULL,
  aliases jsonb NOT NULL DEFAULT '[]',
  category benchmark_category NOT NULL,
  scoring_type benchmark_scoring NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS benchmarks_name_idx ON benchmarks (name);

ALTER TABLE workouts
  ADD COLUMN IF NOT EXISTS benchmark_id text REFERENCES benchmarks(id) ON DELETE SET NULL;

ALTER TABLE workouts
  ADD COLUMN IF NOT EXISTS benchmark_value real;

CREATE INDEX IF NOT EXISTS workouts_user_benchmark_idx ON workouts (user_id, benchmark_id);

-- Per-user unit preference (Metric vs Imperial).
--
-- All stored values stay canonical (weights in kg, distances in m, heights in
-- cm). The preference governs how inputs are interpreted at parse time and how
-- values are presented by the stats and Ask services.

DO $$
BEGIN
  CREATE TYPE user_unit_preference AS ENUM ('metric', 'imperial');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS unit_preference user_unit_preference NOT NULL DEFAULT 'metric';

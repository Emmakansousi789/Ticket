-- Rename internal RLS helpers from the legacy `freebuff_*` names to `ticket_*`.
-- Internal-only hygiene: no user-visible behavior change, and the crypto AAD
-- in src/lib/secretBox.ts intentionally stays "freebuff:dek" (renaming it
-- would invalidate all previously encrypted secrets).
--
-- Policies embed the function call in their bodies, so every policy is
-- re-created against the new names before the old functions are dropped.

-- 1. New helper functions (same definitions, new names).
CREATE OR REPLACE FUNCTION ticket_user_id() RETURNS text AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::text;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION ticket_can_view(uid text) RETURNS boolean AS $$
  SELECT uid = ticket_user_id()
      OR EXISTS (
        SELECT 1
        FROM coach_client_links l
        WHERE l.coach_id = ticket_user_id()
          AND l.client_id = uid
          AND l.status = 'active'
      );
$$ LANGUAGE sql STABLE;

-- 2. Re-create every policy against the new helpers.

DROP POLICY IF EXISTS timeline_entries_tenant ON timeline_entries;
CREATE POLICY timeline_entries_tenant ON timeline_entries
  USING (ticket_can_view(user_id))
  WITH CHECK (user_id = ticket_user_id());

DROP POLICY IF EXISTS workouts_tenant ON workouts;
CREATE POLICY workouts_tenant ON workouts
  USING (ticket_can_view(user_id))
  WITH CHECK (user_id = ticket_user_id());

DROP POLICY IF EXISTS workout_parts_tenant ON workout_parts;
CREATE POLICY workout_parts_tenant ON workout_parts
  USING (
    EXISTS (
      SELECT 1 FROM workouts w
      WHERE w.id = workout_parts.workout_id
        AND ticket_can_view(w.user_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workouts w
      WHERE w.id = workout_parts.workout_id
        AND w.user_id = ticket_user_id()
    )
  );

DROP POLICY IF EXISTS workout_sets_tenant ON workout_sets;
CREATE POLICY workout_sets_tenant ON workout_sets
  USING (
    EXISTS (
      SELECT 1
      FROM workout_parts wp
      JOIN workouts w ON w.id = wp.workout_id
      WHERE wp.id = workout_sets.workout_part_id
        AND ticket_can_view(w.user_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM workout_parts wp
      JOIN workouts w ON w.id = wp.workout_id
      WHERE wp.id = workout_sets.workout_part_id
        AND w.user_id = ticket_user_id()
    )
  );

DROP POLICY IF EXISTS macros_tenant ON macros;
CREATE POLICY macros_tenant ON macros
  USING (ticket_can_view(user_id))
  WITH CHECK (user_id = ticket_user_id());

DROP POLICY IF EXISTS pr_records_tenant ON pr_records;
CREATE POLICY pr_records_tenant ON pr_records
  USING (ticket_can_view(user_id))
  WITH CHECK (user_id = ticket_user_id());

DROP POLICY IF EXISTS progression_events_tenant ON progression_events;
CREATE POLICY progression_events_tenant ON progression_events
  USING (ticket_can_view(user_id))
  WITH CHECK (user_id = ticket_user_id());

DROP POLICY IF EXISTS wearable_connections_tenant ON wearable_connections;
CREATE POLICY wearable_connections_tenant ON wearable_connections
  USING (user_id = ticket_user_id())
  WITH CHECK (user_id = ticket_user_id());

DROP POLICY IF EXISTS coach_client_links_tenant ON coach_client_links;
CREATE POLICY coach_client_links_tenant ON coach_client_links
  USING (coach_id = ticket_user_id() OR client_id = ticket_user_id())
  WITH CHECK (coach_id = ticket_user_id() OR client_id = ticket_user_id());

-- user_ai_settings: strictly single-tenant — a coach can NEVER view these
-- (no ticket_can_view), unlike the analytics tables (migration 0005).
DROP POLICY IF EXISTS user_ai_settings_tenant ON user_ai_settings;
CREATE POLICY user_ai_settings_tenant ON user_ai_settings
  USING (user_id = ticket_user_id())
  WITH CHECK (user_id = ticket_user_id());

-- goals: tenant table like timeline/prs — a linked coach can read (migration 0006).
DROP POLICY IF EXISTS goals_tenant ON goals;
CREATE POLICY goals_tenant ON goals
  USING (ticket_can_view(user_id))
  WITH CHECK (user_id = ticket_user_id());

-- 3. Drop the legacy helpers (only after every reference is gone).
DROP FUNCTION IF EXISTS freebuff_can_view(text);
DROP FUNCTION IF EXISTS freebuff_user_id();

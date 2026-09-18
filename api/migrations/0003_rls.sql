-- Row-Level Security: restrict every multi-tenant table to the authenticated
-- user (plus coaches viewing their linked clients' data).
--
-- Policies read `app.current_user_id`, a session variable stamped onto each
-- connection by the API (see src/db/client.ts + src/db/authContext.ts).
--
-- IMPORTANT: PostgreSQL exempts table owners and superusers from RLS. For
-- enforcement to actually bite, run the API as a non-owner role (e.g.
-- `freebuff_app`) while migrations/seed run as the owning role. In local dev
-- the single role owns the tables, so RLS is inert but harmless.
--
-- Not covered here (auth/invite tables queried outside a tenant context):
--   users, refresh_tokens, coach_codes, movements.
-- Those are protected by scrypt hashing, opaque token hashes, and rate limits.

-- The authenticated user id for the current connection (NULL if unauthenticated).
CREATE OR REPLACE FUNCTION freebuff_user_id() RETURNS text AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::text;
$$ LANGUAGE sql STABLE;

-- True when `uid` is the current user OR the current user is a coach with an
-- active link to `uid` (i.e. a coach may read their client's data).
CREATE OR REPLACE FUNCTION freebuff_can_view(uid text) RETURNS boolean AS $$
  SELECT uid = freebuff_user_id()
      OR EXISTS (
        SELECT 1
        FROM coach_client_links l
        WHERE l.coach_id = freebuff_user_id()
          AND l.client_id = uid
          AND l.status = 'active'
      );
$$ LANGUAGE sql STABLE;

-- timeline_entries
ALTER TABLE timeline_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS timeline_entries_tenant ON timeline_entries;
CREATE POLICY timeline_entries_tenant ON timeline_entries
  USING (freebuff_can_view(user_id))
  WITH CHECK (user_id = freebuff_user_id());

-- workouts
ALTER TABLE workouts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workouts_tenant ON workouts;
CREATE POLICY workouts_tenant ON workouts
  USING (freebuff_can_view(user_id))
  WITH CHECK (user_id = freebuff_user_id());

-- workout_parts (owned via workouts)
ALTER TABLE workout_parts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workout_parts_tenant ON workout_parts;
CREATE POLICY workout_parts_tenant ON workout_parts
  USING (
    EXISTS (
      SELECT 1 FROM workouts w
      WHERE w.id = workout_parts.workout_id
        AND freebuff_can_view(w.user_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workouts w
      WHERE w.id = workout_parts.workout_id
        AND w.user_id = freebuff_user_id()
    )
  );

-- workout_sets (owned via workout_parts -> workouts)
ALTER TABLE workout_sets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workout_sets_tenant ON workout_sets;
CREATE POLICY workout_sets_tenant ON workout_sets
  USING (
    EXISTS (
      SELECT 1
      FROM workout_parts wp
      JOIN workouts w ON w.id = wp.workout_id
      WHERE wp.id = workout_sets.workout_part_id
        AND freebuff_can_view(w.user_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM workout_parts wp
      JOIN workouts w ON w.id = wp.workout_id
      WHERE wp.id = workout_sets.workout_part_id
        AND w.user_id = freebuff_user_id()
    )
  );

-- macros
ALTER TABLE macros ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS macros_tenant ON macros;
CREATE POLICY macros_tenant ON macros
  USING (freebuff_can_view(user_id))
  WITH CHECK (user_id = freebuff_user_id());

-- pr_records
ALTER TABLE pr_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pr_records_tenant ON pr_records;
CREATE POLICY pr_records_tenant ON pr_records
  USING (freebuff_can_view(user_id))
  WITH CHECK (user_id = freebuff_user_id());

-- progression_events
ALTER TABLE progression_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS progression_events_tenant ON progression_events;
CREATE POLICY progression_events_tenant ON progression_events
  USING (freebuff_can_view(user_id))
  WITH CHECK (user_id = freebuff_user_id());

-- wearable_connections (sensitive OAuth tokens — never visible cross-tenant)
ALTER TABLE wearable_connections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wearable_connections_tenant ON wearable_connections;
CREATE POLICY wearable_connections_tenant ON wearable_connections
  USING (user_id = freebuff_user_id())
  WITH CHECK (user_id = freebuff_user_id());

-- coach_client_links (visible to both parties of the link)
ALTER TABLE coach_client_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS coach_client_links_tenant ON coach_client_links;
CREATE POLICY coach_client_links_tenant ON coach_client_links
  USING (coach_id = freebuff_user_id() OR client_id = freebuff_user_id())
  WITH CHECK (coach_id = freebuff_user_id() OR client_id = freebuff_user_id());

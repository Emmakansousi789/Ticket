-- Hardening pass driven by the Supabase security/performance advisors (2026-09-29).
--
-- 1. Pin search_path on the RLS helper functions. Both are referenced inside
--    RLS policies, so a schema-shadowed object name could silently change what
--    they evaluate. `pg_catalog` first blocks operator/function shadowing;
--    `public` is still needed because ticket_can_view reads coach_client_links.
--    (Also clears the advisors' function_search_path_mutable warnings.)
--
-- 2. rls_auto_enable() is a SECURITY DEFINER event-trigger helper that was
--    left executable by anon/authenticated through the Data API
--    (/rest/v1/rpc/rls_auto_enable). Outside a DDL event trigger it can do
--    nothing, but an internet-callable definer function is never a good look:
--    revoke EXECUTE from PUBLIC and the client-facing roles. DDL event
--    triggers fire with the privileges of the command issuer, so the
--    migration/owner role does not need the grant either; keep it callable by
--    postgres and service_role for administrative re-runs.
--
-- 3. Covering indexes for foreign keys the advisor flagged. On referenced-side
--    deletes and FK re-checks Postgres scans the child column; without an
--    index that is a sequential scan. Cheap now while the tables are small;
--    pointless to wait for the first slow ON DELETE CASCADE.
--
-- Not acted on, deliberately:
--    - "RLS enabled but no policy" on users / refresh_tokens / coach_codes /
--      movements / schema_migrations: intentional per 0003_rls.sql — those are
--      reached only through the API's service-role connection or protected by
--      scrypt hashing, opaque token hashes, and rate limits, and every
--      tenant-owned table does have policies.
--    - "Unused index" lints: the tables are effectively empty; revisit after
--      real traffic.

-- 1. search_path pinning ------------------------------------------------------
ALTER FUNCTION public.ticket_user_id()   SET search_path = pg_catalog, public;
ALTER FUNCTION public.ticket_can_view(text) SET search_path = pg_catalog, public;

-- 2. Lock down rls_auto_enable ------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- 3. FK covering indexes ------------------------------------------------------
CREATE INDEX IF NOT EXISTS coach_notes_client_idx        ON coach_notes (client_id);
CREATE INDEX IF NOT EXISTS macros_timeline_entry_idx     ON macros (timeline_entry_id);
CREATE INDEX IF NOT EXISTS moderation_reports_target_idx ON moderation_reports (target_user_id);
CREATE INDEX IF NOT EXISTS pr_records_movement_idx       ON pr_records (movement_id);
CREATE INDEX IF NOT EXISTS pr_records_workout_set_idx    ON pr_records (workout_set_id);
CREATE INDEX IF NOT EXISTS progression_events_from_idx   ON progression_events (from_movement_id);
CREATE INDEX IF NOT EXISTS progression_events_to_idx     ON progression_events (to_movement_id);
CREATE INDEX IF NOT EXISTS workout_sets_movement_idx     ON workout_sets (movement_id);
CREATE INDEX IF NOT EXISTS workouts_benchmark_idx        ON workouts (benchmark_id);
CREATE INDEX IF NOT EXISTS workouts_timeline_entry_idx   ON workouts (timeline_entry_id);

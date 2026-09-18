-- FreeBuff initial schema
-- Mirrors src/db/schema.ts. Forward-only; see src/db/migrate.ts.

CREATE TYPE user_role AS ENUM ('personal', 'coach');
CREATE TYPE timeline_entry_type AS ENUM ('workout','macros','sleep','recovery','strain','stress','activity','note');
CREATE TYPE timeline_source AS ENUM ('ai_chat','ai_voice','ai_image','manual','whoop','garmin','apple_health','google_health_connect');
CREATE TYPE workout_part_type AS ENUM ('for_time','amrap','emom','rounds','strength','skill','other');
CREATE TYPE set_metric AS ENUM ('weight','reps','time','distance','rounds');
CREATE TYPE pr_event_type AS ENUM ('pr','progression');
CREATE TYPE wearable_provider AS ENUM ('whoop','garmin','apple_health','google_health_connect');
CREATE TYPE link_status AS ENUM ('pending','active','revoked');

CREATE TABLE users (
  id text PRIMARY KEY,
  email varchar(320) NOT NULL,
  password_hash text NOT NULL,
  display_name varchar(120) NOT NULL,
  role user_role NOT NULL DEFAULT 'personal',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_idx ON users (email);

CREATE TABLE refresh_tokens (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  family_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  rotated_from_id text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX refresh_tokens_hash_idx ON refresh_tokens (token_hash);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);

CREATE TABLE timeline_entries (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  entry_type timeline_entry_type NOT NULL,
  source timeline_source NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  confidence real,
  provider_external_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX timeline_user_date_idx ON timeline_entries (user_id, entry_date);
CREATE INDEX timeline_user_type_idx ON timeline_entries (user_id, entry_type);
CREATE UNIQUE INDEX timeline_provider_dedupe_idx
  ON timeline_entries (user_id, source, provider_external_id);

CREATE TABLE workouts (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  timeline_entry_id text NOT NULL REFERENCES timeline_entries(id) ON DELETE CASCADE,
  title varchar(200),
  started_at timestamptz,
  completed_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workouts_user_idx ON workouts (user_id, completed_at);

CREATE TABLE workout_parts (
  id text PRIMARY KEY,
  workout_id text NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  "order" integer NOT NULL,
  name varchar(200),
  type workout_part_type NOT NULL DEFAULT 'other',
  rounds integer,
  time_cap_seconds integer,
  duration_seconds integer,
  result varchar(200),
  notes text
);
CREATE INDEX workout_parts_workout_idx ON workout_parts (workout_id, "order");

CREATE TABLE movements (
  id text PRIMARY KEY,
  canonical_name varchar(200) NOT NULL,
  aliases jsonb NOT NULL DEFAULT '[]'::jsonb,
  category varchar(80),
  unit set_metric NOT NULL DEFAULT 'weight',
  progression_family varchar(120),
  progression_rank integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX movements_canonical_idx ON movements (canonical_name);
CREATE INDEX movements_family_idx ON movements (progression_family, progression_rank);

CREATE TABLE workout_sets (
  id text PRIMARY KEY,
  workout_part_id text NOT NULL REFERENCES workout_parts(id) ON DELETE CASCADE,
  "order" integer NOT NULL,
  movement_id text REFERENCES movements(id) ON DELETE SET NULL,
  movement_raw varchar(200),
  reps integer,
  weight_kg real,
  distance_m real,
  duration_seconds integer,
  rounds integer,
  notes text
);
CREATE INDEX workout_sets_part_idx ON workout_sets (workout_part_id, "order");

CREATE TABLE macros (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  timeline_entry_id text NOT NULL REFERENCES timeline_entries(id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  meal_name varchar(120),
  calories integer,
  protein_g real,
  carbs_g real,
  fat_g real,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX macros_user_date_idx ON macros (user_id, entry_date);

CREATE TABLE pr_records (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movement_id text NOT NULL REFERENCES movements(id) ON DELETE CASCADE,
  workout_set_id text REFERENCES workout_sets(id) ON DELETE SET NULL,
  metric set_metric NOT NULL,
  value real NOT NULL,
  achieved_at timestamptz NOT NULL DEFAULT now(),
  type pr_event_type NOT NULL DEFAULT 'pr'
);
CREATE INDEX pr_records_user_movement_idx ON pr_records (user_id, movement_id, metric);

CREATE TABLE progression_events (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family varchar(120) NOT NULL,
  from_movement_id text REFERENCES movements(id) ON DELETE SET NULL,
  to_movement_id text NOT NULL REFERENCES movements(id) ON DELETE CASCADE,
  achieved_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX progression_events_user_idx ON progression_events (user_id, family);

CREATE TABLE wearable_connections (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider wearable_provider NOT NULL,
  access_token_enc text,
  refresh_token_enc text,
  access_token_expires_at timestamptz,
  scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
  external_user_id text,
  status varchar(40) NOT NULL DEFAULT 'active',
  last_synced_at timestamptz,
  last_sync_cursor text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX wearable_connections_user_provider_idx
  ON wearable_connections (user_id, provider);

CREATE TABLE coach_codes (
  id text PRIMARY KEY,
  coach_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code varchar(24) NOT NULL,
  active boolean NOT NULL DEFAULT true,
  max_attempts integer NOT NULL DEFAULT 5,
  attempt_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX coach_codes_code_idx ON coach_codes (code);
CREATE INDEX coach_codes_coach_idx ON coach_codes (coach_id);

CREATE TABLE coach_client_links (
  id text PRIMARY KEY,
  coach_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status link_status NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  connected_at timestamptz
);
CREATE UNIQUE INDEX coach_client_link_idx ON coach_client_links (coach_id, client_id);
CREATE INDEX coach_client_links_client_idx ON coach_client_links (client_id);

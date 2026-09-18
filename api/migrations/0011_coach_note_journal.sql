-- Coach note journal: multiple dated notes per coach-client link.
-- Replaces the single free-text coach_notes column as the source of truth for
-- the Notes tab; each note is a separate expandable card with its own history.
CREATE TABLE coach_notes (
  id text PRIMARY KEY,
  coach_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coach_notes_link_idx ON coach_notes (coach_id, client_id);
CREATE INDEX coach_notes_created_idx ON coach_notes (coach_id, client_id, created_at DESC);

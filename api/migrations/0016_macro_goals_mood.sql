-- Daily macro goals on the user record (optional; all fields nullable).
-- Stored as one JSON document: {"calories":2400,"proteinG":160,"carbsG":250,"fatG":70}
ALTER TABLE users ADD COLUMN IF NOT EXISTS macro_goals jsonb;

-- Mood becomes a first-class timeline entry type so parsed mood/energy notes
-- land in the timeline as chartable vitality entries. PG 12+ permits ADD VALUE
-- inside a transaction as long as the value is not used in the same one.
ALTER TYPE timeline_entry_type ADD VALUE IF NOT EXISTS 'mood';

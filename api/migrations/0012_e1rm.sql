-- Estimated one-rep max (e1RM) for strength sets.
-- Computed at log time via the Epley formula (weight * (1 + reps/30)) and
-- stored so strength progress can be charted without re-deriving every read.
ALTER TABLE workout_sets
  ADD COLUMN e1rm_kg real;

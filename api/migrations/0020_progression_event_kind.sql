-- Equipment-change progression events (e.g. box height 20" → 24" on the same
-- movement) are stored in the same progression_events table as movement
-- upgrades, distinguished by `kind`. `detail` carries the human-readable
-- change (e.g. '20" → 24"').
ALTER TABLE progression_events
  ADD COLUMN kind varchar(40) NOT NULL DEFAULT 'movement_upgrade',
  ADD COLUMN detail varchar(120);

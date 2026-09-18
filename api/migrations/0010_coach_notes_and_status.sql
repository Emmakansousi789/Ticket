-- Coach notes and client lifecycle status
ALTER TABLE coach_client_links
  ADD COLUMN coach_notes text,
  ADD COLUMN client_status varchar(20) NOT NULL DEFAULT 'active';
-- client_status: 'active' | 'paused' | 'archived'
-- 'paused' = temporarily disabled (client taking a break)
-- 'archived' = coach removed from active view (soft-delete)

-- FreeBuff: per-user IANA timezone for correct calendar-day filing.
ALTER TABLE users ADD COLUMN timezone varchar(64) NOT NULL DEFAULT 'UTC';

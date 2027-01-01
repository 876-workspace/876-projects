-- The stored values are UTC without a zone.
ALTER TABLE projects_reminder_offsets
  ALTER COLUMN retry_at TYPE TIMESTAMPTZ(3) USING retry_at AT TIME ZONE 'UTC';

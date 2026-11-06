ALTER TABLE projects_ai_catalog_sync_runs
  ADD COLUMN entities_unchanged INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN entities_skipped_by_precedence INTEGER NOT NULL DEFAULT 0;

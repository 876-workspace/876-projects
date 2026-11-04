ALTER TABLE "projects_docs_teamspace_team_bindings"
  ADD COLUMN "last_synced_at" BIGINT,
  ADD COLUMN "last_sync_status" TEXT,
  ADD COLUMN "last_sync_error" TEXT;

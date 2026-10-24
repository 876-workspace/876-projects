ALTER TABLE "projects_executions"
  ADD COLUMN "session_title" TEXT,
  ADD COLUMN "session_stage" TEXT,
  ADD COLUMN "session_note" TEXT,
  ADD COLUMN "session_outcome" TEXT,
  ADD COLUMN "identity_sources" JSONB;

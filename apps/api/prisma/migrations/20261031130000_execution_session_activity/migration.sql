-- Current sanitized activity of an agent session, overwritten in place.
ALTER TABLE "projects_executions"
  ADD COLUMN "session_activity_text" TEXT,
  ADD COLUMN "session_activity_kind" TEXT,
  ADD COLUMN "session_activity_source" TEXT,
  ADD COLUMN "session_activity_title" TEXT,
  ADD COLUMN "session_activity_at" BIGINT;

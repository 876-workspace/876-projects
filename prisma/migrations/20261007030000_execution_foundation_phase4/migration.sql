-- Phase 4: make execution reports useful for typed evidence and artifacts.
-- The existing Markdown body and source reference remain backward compatible.

ALTER TABLE "projects_agent_execution_reports"
  ADD COLUMN "artifact_type" TEXT,
  ADD COLUMN "artifact_metadata" JSONB;

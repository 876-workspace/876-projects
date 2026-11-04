ALTER TABLE "projects_ai_model_observations"
  ADD COLUMN "resolved_at" BIGINT,
  ADD COLUMN "resolved_by_user_id" TEXT,
  ADD COLUMN "resolved_by_execution_id" TEXT,
  ADD COLUMN "resolution_note" TEXT;

ALTER TABLE "projects_ai_model_observations"
  ADD CONSTRAINT "projects_ai_observation_resolution_status_check"
  CHECK ("resolution_status" IN ('unresolved', 'pending', 'resolved', 'rejected'));

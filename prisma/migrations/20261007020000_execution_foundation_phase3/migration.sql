-- Phase 3: generalize a run with session attribution and explicit execution
-- classification/outcome while preserving existing Delivery columns/values.

ALTER TABLE "projects_implementation_runs"
  ADD COLUMN "harness_session_id" TEXT,
  ADD COLUMN "execution_pattern" TEXT,
  ADD COLUMN "base_revision" TEXT,
  ADD COLUMN "outcome" TEXT,
  ADD COLUMN "completion_summary" TEXT;

ALTER TABLE "projects_implementation_runs"
  ADD CONSTRAINT "projects_implementation_runs_harness_session_fkey"
  FOREIGN KEY ("harness_session_id") REFERENCES "projects_harness_sessions"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "projects_implementation_runs_tenant_harness_session_idx"
  ON "projects_implementation_runs"("tenant_id", "harness_session_id");

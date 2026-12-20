-- Restarting a lost or interrupted runtime creates a new attempt on the same
-- Execution. The previous binding id and reason preserve the handoff without
-- introducing a second Execution or a cross-service reference.
ALTER TABLE "projects_execution_runtime_bindings"
  ADD COLUMN "attempt_number" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "previous_runtime_binding_id" TEXT,
  ADD COLUMN "restart_reason" TEXT;

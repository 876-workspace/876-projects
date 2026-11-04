ALTER TABLE "projects_execution_runtime_bindings"
  ADD COLUMN "runtime_status" TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN "runtime_updated_at" BIGINT,
  ADD COLUMN "exit_code" INTEGER,
  ADD COLUMN "termination_reason" TEXT;

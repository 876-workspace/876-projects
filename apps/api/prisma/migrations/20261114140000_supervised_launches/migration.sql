ALTER TABLE "projects_machines" ADD COLUMN "observed_processes" JSONB;

ALTER TABLE "projects_execution_runtime_bindings"
  ADD COLUMN "pid_start_time" TEXT,
  ADD COLUMN "account" TEXT;

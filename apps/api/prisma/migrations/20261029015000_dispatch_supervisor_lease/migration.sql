ALTER TABLE "projects_runs"
  ADD COLUMN "dispatch_supervisor_execution_id" TEXT,
  ADD COLUMN "dispatch_supervisor_lease_id" TEXT,
  ADD COLUMN "dispatch_supervisor_lease_expires_at" BIGINT;

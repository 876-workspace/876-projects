ALTER TABLE "projects_run_dispatch_attempts"
  ADD COLUMN "model_identifier" TEXT,
  ADD COLUMN "worker_pid" INTEGER,
  ADD COLUMN "worker_host" TEXT;

ALTER TABLE "projects_run_dispatch_attempts"
  ADD COLUMN "base_revision" TEXT,
  ADD COLUMN "result_revision" TEXT,
  ADD COLUMN "verification_count" INTEGER;

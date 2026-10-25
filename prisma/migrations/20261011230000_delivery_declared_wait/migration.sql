ALTER TABLE "projects_implementation_runs"
  ADD COLUMN "wait_reason" TEXT,
  ADD COLUMN "wait_expected_until" BIGINT;

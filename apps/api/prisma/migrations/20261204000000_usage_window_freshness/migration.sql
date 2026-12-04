ALTER TABLE "projects_agent_limit_snapshots"
  ADD COLUMN "received_at" BIGINT,
  ADD COLUMN "unreadable_reason" TEXT,
  ADD COLUMN "unreadable_at" BIGINT;

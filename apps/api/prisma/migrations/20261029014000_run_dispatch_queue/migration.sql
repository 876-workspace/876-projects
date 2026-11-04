ALTER TABLE "projects_runs" ADD COLUMN "dispatch_concurrency" INTEGER NOT NULL DEFAULT 5;
CREATE TABLE "projects_run_dispatch_items" (
 "id" TEXT PRIMARY KEY, "tenant_id" TEXT NOT NULL REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "run_id" TEXT NOT NULL REFERENCES "projects_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "parent_execution_id" TEXT NOT NULL, "issue_id" TEXT NOT NULL, "task_id" TEXT NOT NULL, "brief_id" TEXT NOT NULL,
 "priority" INTEGER NOT NULL DEFAULT 0, "depends_on" JSONB NOT NULL DEFAULT '[]'::jsonb, "spec" JSONB NOT NULL, "policy" JSONB NOT NULL,
 "state" TEXT NOT NULL DEFAULT 'queued', "attempt_count" INTEGER NOT NULL DEFAULT 0, "lease_id" TEXT, "lease_expires_at" BIGINT,
 "previous_summary" TEXT, "created_at" BIGINT NOT NULL, "updated_at" BIGINT NOT NULL,
 CONSTRAINT "projects_run_dispatch_items_run_id_task_id_key" UNIQUE ("run_id", "task_id")
);
CREATE INDEX "projects_run_dispatch_items_tenant_id_run_id_state_priority_idx" ON "projects_run_dispatch_items" ("tenant_id", "run_id", "state", "priority");
CREATE TABLE "projects_run_dispatch_attempts" (
 "id" TEXT PRIMARY KEY, "tenant_id" TEXT NOT NULL REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "item_id" TEXT NOT NULL REFERENCES "projects_run_dispatch_items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "attempt_number" INTEGER NOT NULL, "lease_id" TEXT NOT NULL, "execution_id" TEXT, "status" TEXT NOT NULL DEFAULT 'running',
 "harness" TEXT NOT NULL, "model_profile" TEXT, "effort" TEXT, "worktree" TEXT, "started_at" BIGINT NOT NULL,
 "heartbeat_at" BIGINT NOT NULL, "lease_expires_at" BIGINT NOT NULL, "summary" TEXT, "finished_at" BIGINT,
 CONSTRAINT "projects_run_dispatch_attempts_item_id_attempt_number_key" UNIQUE ("item_id", "attempt_number")
);
CREATE INDEX "projects_run_dispatch_attempts_tenant_id_item_id_idx" ON "projects_run_dispatch_attempts" ("tenant_id", "item_id");

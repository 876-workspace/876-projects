-- The delivery lists read one page at a time in the order people see. These
-- indexes hold that order, and find failures and usage without a full scan.

-- DropIndex
DROP INDEX "projects_runs_tenant_id_project_id_idx";

-- CreateIndex
CREATE INDEX "projects_runs_tenant_id_created_at_idx" ON "projects_runs"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "projects_runs_tenant_id_updated_at_idx" ON "projects_runs"("tenant_id", "updated_at");

-- CreateIndex
CREATE INDEX "projects_runs_tenant_id_project_id_created_at_idx" ON "projects_runs"("tenant_id", "project_id", "created_at");

-- CreateIndex
CREATE INDEX "projects_executions_tenant_id_status_idx" ON "projects_executions"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "projects_verifications_tenant_id_status_idx" ON "projects_verifications"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "projects_usage_observations_tenant_id_run_id_idx" ON "projects_usage_observations"("tenant_id", "run_id");

-- CreateIndex
CREATE INDEX "projects_behaviour_changes_tenant_id_created_at_idx" ON "projects_behaviour_changes"("tenant_id", "created_at");

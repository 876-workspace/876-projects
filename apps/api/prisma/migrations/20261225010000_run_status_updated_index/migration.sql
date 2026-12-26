-- CreateIndex
CREATE INDEX "projects_runs_tenant_id_status_updated_at_idx" ON "projects_runs"("tenant_id", "status", "updated_at");

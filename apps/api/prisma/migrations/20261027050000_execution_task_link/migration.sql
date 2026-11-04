ALTER TABLE "projects_executions" ADD COLUMN "task_id" TEXT;
CREATE INDEX "projects_executions_tenant_id_task_id_idx" ON "projects_executions"("tenant_id", "task_id");
ALTER TABLE "projects_executions" ADD CONSTRAINT "projects_executions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "projects_run_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

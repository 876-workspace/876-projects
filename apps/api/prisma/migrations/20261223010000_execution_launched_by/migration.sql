-- An independent orchestrator is a root session. This records which session
-- launched it, as information only: it is not lineage and carries no foreign key.
ALTER TABLE "projects_executions"
  ADD COLUMN "launched_by_execution_id" TEXT;

CREATE INDEX "projects_executions_tenant_id_launched_by_execution_id_idx"
  ON "projects_executions" ("tenant_id", "launched_by_execution_id");

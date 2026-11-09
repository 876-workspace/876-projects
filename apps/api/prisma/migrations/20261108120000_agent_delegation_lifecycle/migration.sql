ALTER TABLE "projects_executions"
  ADD COLUMN "native_ref" TEXT,
  ADD COLUMN "continuation_of_execution_id" TEXT,
  ADD COLUMN "continuation_note" TEXT;

ALTER TABLE "projects_executions"
  ADD CONSTRAINT "projects_executions_continuation_of_execution_id_fkey"
  FOREIGN KEY ("continuation_of_execution_id") REFERENCES "projects_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "projects_executions_tenant_id_native_ref_idx" ON "projects_executions"("tenant_id", "native_ref");

ALTER TABLE "projects_execution_runtime_bindings"
  ADD COLUMN "pid" INTEGER,
  ADD COLUMN "host_id" TEXT,
  ADD COLUMN "heartbeat_at" BIGINT;

ALTER TABLE "projects_execution_runtime_bindings"
  DROP CONSTRAINT IF EXISTS "projects_execution_runtime_bindings_authority_check",
  ADD CONSTRAINT "projects_execution_runtime_bindings_authority_check" CHECK ("authority" IN ('projects', 'external', 'observed'));

CREATE INDEX "projects_execution_runtime_bindings_runtime_status_heartbeat_at_idx" ON "projects_execution_runtime_bindings"("runtime_status", "heartbeat_at");

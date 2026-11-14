CREATE TABLE "projects_operation_locks" (
  "tenant_id" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "holder_execution_id" TEXT NOT NULL,
  "machineId" TEXT NOT NULL,
  "fencing_token" BIGINT NOT NULL,
  "expires_at" BIGINT NOT NULL,
  CONSTRAINT "projects_operation_locks_pkey" PRIMARY KEY ("tenant_id", "scope")
);
CREATE INDEX "projects_operation_locks_tenant_id_expires_at_idx"
  ON "projects_operation_locks"("tenant_id", "expires_at");

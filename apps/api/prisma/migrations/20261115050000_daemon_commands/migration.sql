-- CreateTable
CREATE TABLE "projects_daemon_commands" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "machine_id" TEXT NOT NULL,
    "machine_label" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "execution_id" TEXT,
    "run_id" TEXT,
    "requested_by_execution_id" TEXT,
    "payload" JSONB NOT NULL,
    "result" JSONB,
    "created_at" BIGINT NOT NULL,
    "acknowledged_at" BIGINT,
    "started_at" BIGINT,
    "finished_at" BIGINT,
    "expires_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_daemon_commands_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_daemon_commands_tenant_id_machine_id_status_expires_at_idx" ON "projects_daemon_commands"("tenant_id", "machine_id", "status", "expires_at");

-- CreateIndex
CREATE INDEX "projects_daemon_commands_tenant_id_requested_by_execution_id_idx" ON "projects_daemon_commands"("tenant_id", "requested_by_execution_id");

-- AddForeignKey
ALTER TABLE "projects_daemon_commands" ADD CONSTRAINT "projects_daemon_commands_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

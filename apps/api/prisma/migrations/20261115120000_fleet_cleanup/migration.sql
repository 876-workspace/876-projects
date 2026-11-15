ALTER TABLE "projects_machines"
  ADD COLUMN "stop_candidates" JSONB,
  ADD COLUMN "cleanup_report" JSONB;

CREATE TABLE "projects_machine_commands" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "machine_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "run_id" TEXT,
  "pid" INTEGER,
  "start_time" TEXT,
  "requested_by" TEXT NOT NULL,
  "requested_at" BIGINT NOT NULL,
  "delivered_at" BIGINT,
  "completed_at" BIGINT,
  "result" JSONB,
  CONSTRAINT "projects_machine_commands_tenant_id_machine_id_fkey" FOREIGN KEY ("tenant_id", "machine_id") REFERENCES "projects_machines"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "projects_machine_commands_tenant_id_machine_id_completed_at_idx"
  ON "projects_machine_commands"("tenant_id", "machine_id", "completed_at");

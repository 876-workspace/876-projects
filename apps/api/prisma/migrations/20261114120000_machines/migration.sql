CREATE TABLE "projects_machines" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'agents',
  "os_fingerprint" TEXT,
  "facts" JSONB,
  "snapshot" JSONB,
  "sampled_at" BIGINT,
  "last_heartbeat_at" BIGINT,
  "inventories" JSONB,
  "draining" BOOLEAN NOT NULL DEFAULT false,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_machines_pkey" PRIMARY KEY ("tenant_id", "id"),
  CONSTRAINT "projects_machines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "projects_machine_enrollments" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "machine_id" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL UNIQUE,
  "revoked_at" BIGINT,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "projects_machine_enrollments_tenant_id_machine_id_fkey" FOREIGN KEY ("tenant_id", "machine_id") REFERENCES "projects_machines"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "projects_machine_enrollments_tenant_id_machine_id_idx" ON "projects_machine_enrollments"("tenant_id", "machine_id");

ALTER TABLE "projects_execution_runtime_bindings" RENAME COLUMN "host_id" TO "machine_id";
ALTER TABLE "projects_execution_runtime_bindings" ADD COLUMN "tenant_id" TEXT;
UPDATE "projects_execution_runtime_bindings" b SET "tenant_id" = e."tenant_id"
FROM "projects_executions" e WHERE e."id" = b."execution_id";
ALTER TABLE "projects_execution_runtime_bindings" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "projects_agent_limit_snapshots" RENAME COLUMN "host_id" TO "machine_id";
ALTER INDEX "projects_agent_limit_snapshots_tenant_id_host_id_harness_ke_key"
  RENAME TO "projects_agent_limit_snapshots_machine_account_window_key";
ALTER TABLE "projects_runtime_session_bindings" RENAME COLUMN "host_identity" TO "machine_id";

INSERT INTO "projects_machines" ("id", "tenant_id", "label", "created_at", "updated_at")
SELECT "machine_id", "tenant_id", "machine_id", EXTRACT(EPOCH FROM now())::BIGINT, EXTRACT(EPOCH FROM now())::BIGINT
FROM (
  SELECT "tenant_id", "machine_id" FROM "projects_execution_runtime_bindings"
  UNION SELECT "tenant_id", "machine_id" FROM "projects_agent_limit_snapshots"
  UNION SELECT "tenant_id", "machine_id" FROM "projects_runtime_session_bindings"
) ids WHERE "machine_id" IS NOT NULL;

ALTER TABLE "projects_execution_runtime_bindings" ADD CONSTRAINT "projects_execution_runtime_bindings_tenant_id_machine_id_fkey"
  FOREIGN KEY ("tenant_id", "machine_id") REFERENCES "projects_machines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects_agent_limit_snapshots" ADD CONSTRAINT "projects_agent_limit_snapshots_tenant_id_machine_id_fkey"
  FOREIGN KEY ("tenant_id", "machine_id") REFERENCES "projects_machines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects_runtime_session_bindings" ADD CONSTRAINT "projects_runtime_session_bindings_tenant_id_machine_id_fkey"
  FOREIGN KEY ("tenant_id", "machine_id") REFERENCES "projects_machines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

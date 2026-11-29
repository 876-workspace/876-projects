CREATE TABLE "projects_run_dispatch_supervisors" (
  "run_id" TEXT NOT NULL REFERENCES "projects_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "parent_execution_id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "lease_id" TEXT NOT NULL,
  "expires_at" BIGINT NOT NULL,
  PRIMARY KEY ("run_id", "parent_execution_id")
);
CREATE INDEX "projects_run_dispatch_supervisors_tenant_id_expires_at_idx" ON "projects_run_dispatch_supervisors" ("tenant_id", "expires_at");
INSERT INTO "projects_run_dispatch_supervisors" ("run_id", "parent_execution_id", "tenant_id", "lease_id", "expires_at")
SELECT "id", "dispatch_supervisor_execution_id", "tenant_id", "dispatch_supervisor_lease_id", "dispatch_supervisor_lease_expires_at"
FROM "projects_runs" WHERE "dispatch_supervisor_execution_id" IS NOT NULL AND "dispatch_supervisor_lease_id" IS NOT NULL AND "dispatch_supervisor_lease_expires_at" IS NOT NULL;
ALTER TABLE "projects_runs" DROP COLUMN "dispatch_supervisor_execution_id", DROP COLUMN "dispatch_supervisor_lease_id", DROP COLUMN "dispatch_supervisor_lease_expires_at";

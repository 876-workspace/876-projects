-- Phase 4 (from phase 3): WorkflowState kept the older UNIQUE (id, tenant_id)
-- beside UNIQUE (tenant_id, id). The Issue relation that used the old key now
-- uses the tenant-leading one, and the old key is dropped. The old key goes
-- before the new foreign key is added, so PostgreSQL binds the new key to
-- UNIQUE (tenant_id, id) (it may pick either index when both exist).

ALTER TABLE "projects_issues" DROP CONSTRAINT IF EXISTS "projects_issues_workflow_state_id_tenant_id_fkey";
DROP INDEX IF EXISTS "projects_workflow_states_id_tenant_id_key";

ALTER TABLE "projects_issues" ADD CONSTRAINT "projects_issues_tenant_id_workflow_state_id_fkey"
  FOREIGN KEY ("tenant_id", "workflow_state_id") REFERENCES "projects_workflow_states"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_issues" VALIDATE CONSTRAINT "projects_issues_tenant_id_workflow_state_id_fkey";

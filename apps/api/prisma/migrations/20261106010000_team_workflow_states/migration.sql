ALTER TABLE "projects_workflow_states" ADD COLUMN "team_id" TEXT;

DROP INDEX "projects_workflow_states_tenant_id_key_key";
CREATE UNIQUE INDEX "projects_workflow_states_tenant_id_team_id_key_key"
  ON "projects_workflow_states" ("tenant_id", "team_id", "key");
CREATE UNIQUE INDEX "projects_workflow_states_tenant_default_key_key"
  ON "projects_workflow_states" ("tenant_id", "key") WHERE "team_id" IS NULL;

ALTER TABLE "projects_workflow_states"
  ADD CONSTRAINT "projects_workflow_states_tenant_id_team_id_fkey"
  FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams" ("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

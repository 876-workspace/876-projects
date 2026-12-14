BEGIN;
ALTER TABLE "projects_goals" ADD COLUMN "team_id" TEXT;
ALTER TABLE "projects_goals" ADD CONSTRAINT "projects_goals_tenant_id_team_id_fkey"
  FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams" ("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "projects_goals_tenant_team_status_idx"
  ON "projects_goals" ("tenant_id", "team_id", "status");
COMMIT;

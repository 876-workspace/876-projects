-- Team-local keys must not collide with (or disclose the existence of) another Team's templates.
-- The old workspace-wide unique constraint means all existing rows already fit both indexes.
BEGIN;

ALTER TABLE "projects_project_templates"
  DROP CONSTRAINT "projects_project_templates_tenant_key_uidx";

CREATE UNIQUE INDEX "projects_tpl_active_workspace_key_uidx"
  ON "projects_project_templates" ("tenant_id", "kind", "key")
  WHERE "team_id" IS NULL AND "deleted_at" IS NULL;

CREATE UNIQUE INDEX "projects_tpl_active_team_key_uidx"
  ON "projects_project_templates" ("tenant_id", "kind", "team_id", "key")
  WHERE "team_id" IS NOT NULL AND "deleted_at" IS NULL;

COMMIT;

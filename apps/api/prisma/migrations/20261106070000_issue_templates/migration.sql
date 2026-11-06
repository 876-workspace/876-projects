ALTER TABLE "projects_project_templates"
  ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'project',
  ADD COLUMN "team_id" TEXT;

CREATE INDEX "projects_tpl_tenant_kind_team_idx"
  ON "projects_project_templates" ("tenant_id", "kind", "team_id");

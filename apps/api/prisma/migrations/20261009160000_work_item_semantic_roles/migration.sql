ALTER TABLE "projects_project_development_policies"
  ADD COLUMN "work_item_roles" JSONB NOT NULL DEFAULT '{}'::jsonb;

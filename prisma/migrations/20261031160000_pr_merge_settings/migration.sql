ALTER TABLE "projects_github_project_configs"
  ADD COLUMN "allow_merge_from_projects" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "require_verification_for_merge" BOOLEAN NOT NULL DEFAULT false;

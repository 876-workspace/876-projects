ALTER TABLE "projects_project_development_policies" ADD COLUMN "policy_version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "projects_project_development_policies" ADD COLUMN "reconciliation_policy" TEXT NOT NULL DEFAULT 'required';
ALTER TABLE "projects_project_development_policies" ADD COLUMN "development_link_policy" TEXT NOT NULL DEFAULT 'when-known';

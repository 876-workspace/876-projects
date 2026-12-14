ALTER TABLE "projects_tenants"
  ADD COLUMN "export_policy" TEXT NOT NULL DEFAULT 'existing-access',
  ADD CONSTRAINT "projects_workspace_export_policy_valid"
    CHECK ("export_policy" IN ('existing-access', 'admins-only', 'disabled'));

-- M20 required-for-health rollout: projects carry a Docs enforcement level
-- separate from assessment. New and migrated rows default to
-- required-for-health; v1 legacy snapshots keep advisory semantics in code.
ALTER TABLE "projects_project_development_policies" ADD COLUMN "docs_enforcement_policy" TEXT NOT NULL DEFAULT 'required-for-health';

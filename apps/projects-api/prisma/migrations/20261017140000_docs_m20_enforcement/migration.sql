-- M20 advisory rollout: projects carry a Docs enforcement level separate
-- from assessment. New and migrated rows default to advisory until shadow
-- validation measures quality on real history; required-for-health and the
-- Tier 1 gate stay explicit opt-ins. v1 legacy snapshots keep advisory
-- semantics in code.
ALTER TABLE "projects_project_development_policies" ADD COLUMN "docs_enforcement_policy" TEXT NOT NULL DEFAULT 'advisory';

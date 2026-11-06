-- M20 advisory-default correction: Docs enforcement stays advisory until
-- shadow validation measures quality on real history. Synthetic shadow
-- coverage is regression protection, not rollout evidence.
-- Default-only repair for databases that already applied the M20 column
-- with the premature required-for-health default: future rows default to
-- advisory. Stored values are left untouched, so explicit
-- required-for-health opt-ins survive. Rows backfilled by the original M20
-- default are indistinguishable from explicit opt-ins without evidence and
-- are therefore preserved, never rewritten here.
ALTER TABLE "projects_project_development_policies" ALTER COLUMN "docs_enforcement_policy" SET DEFAULT 'advisory';

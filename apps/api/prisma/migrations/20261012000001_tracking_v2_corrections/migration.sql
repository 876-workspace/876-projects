-- Tracking v2 corrections: genuine v1 semantics for pre-existing policies,
-- v2 defaults for future rows, and the immutable per-run policy snapshot.
--
-- The initial v2 migration backfilled every existing row with
-- reconciliation_policy 'required', which is not a true legacy policy.
-- Version-1 rows keep legacy expectations (recommended reconciliation), so
-- restore that value for all rows still on version 1.
UPDATE "projects_project_development_policies" SET "reconciliation_policy" = 'recommended' WHERE "policy_version" = 1;

-- Future rows are v2 unless explicitly adopted otherwise.
ALTER TABLE "projects_project_development_policies" ALTER COLUMN "policy_version" SET DEFAULT 2;
ALTER TABLE "projects_project_development_policies" ALTER COLUMN "tracking_mode" SET DEFAULT 'standard';
ALTER TABLE "projects_project_development_policies" ALTER COLUMN "report_policy" SET DEFAULT 'all-executions';
ALTER TABLE "projects_project_development_policies" ALTER COLUMN "docs_impact_policy" SET DEFAULT 'required';
ALTER TABLE "projects_project_development_policies" ALTER COLUMN "reconciliation_policy" SET DEFAULT 'required';
ALTER TABLE "projects_project_development_policies" ALTER COLUMN "development_link_policy" SET DEFAULT 'when-known';

-- Immutable per-run tracking expectations. NULL means the run predates
-- snapshots and resolves to legacy v1 semantics at read time.
ALTER TABLE "projects_implementation_runs" ADD COLUMN "tracking_policy_snapshot" TEXT;
ALTER TABLE "projects_implementation_runs" ADD COLUMN "reconciled_at" BIGINT;
ALTER TABLE "projects_implementation_runs" ADD COLUMN "reconciled_by_execution_id" TEXT;
ALTER TABLE "projects_implementation_runs" ADD COLUMN "reconciliation_source_ref" TEXT;
ALTER TABLE "projects_implementation_runs" ADD COLUMN "documentation_evidence" JSONB;

ALTER TABLE "projects_software_entity_links" ADD COLUMN "docs_status" TEXT;
ALTER TABLE "projects_software_entity_links" ADD COLUMN "docs_reason" TEXT;

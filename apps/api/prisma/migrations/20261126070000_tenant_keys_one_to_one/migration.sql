-- One-to-one children keep exactly one unique key (PROJ-139 Phase 3, follow-up to subjects 2 to 6).
--
-- Prisma needs a one-to-one child to be unique on the whole tenant-keyed relation, so
-- subjects 2 to 6 added a unique index on (tenant_id, parent_id) beside the older
-- single-column unique key. Two unique indexes on one table break database-native upserts:
-- under concurrency, INSERT ... ON CONFLICT (parent_id) raised on the other index (168 of
-- 1,800 concurrent upserts failed on a local copy). For the tables that are upserted, the
-- single-column key is dropped: (tenant_id, parent_id) is as strict, because the composite
-- foreign key ties parent_id to one tenant's parent row and parent ids are globally unique.
-- GitHub project configuration becomes keyed by (tenant_id, project_id).
-- Left as they are, with a unique key beside the primary key and no upsert on them:
-- projects_execution_launch_provenance, projects_execution_runtime_bindings,
-- projects_model_calls, projects_release_units, projects_github_repository_connections.

-- DropIndex
ALTER TABLE "projects_run_cleanup_receipts" DROP CONSTRAINT IF EXISTS "projects_run_cleanup_receipts_run_id_key";
DROP INDEX IF EXISTS "projects_run_cleanup_receipts_run_id_key";
-- DropIndex
ALTER TABLE "projects_execution_usage" DROP CONSTRAINT IF EXISTS "projects_execution_usage_execution_id_key";
DROP INDEX IF EXISTS "projects_execution_usage_execution_id_key";
-- DropIndex
ALTER TABLE "projects_project_development_policies" DROP CONSTRAINT IF EXISTS "projects_project_development_policies_project_id_key";
DROP INDEX IF EXISTS "projects_project_development_policies_project_id_key";
-- DropIndex
ALTER TABLE "projects_docs_generated_sources" DROP CONSTRAINT IF EXISTS "projects_docs_generated_sources_section_id_key";
DROP INDEX IF EXISTS "projects_docs_generated_sources_section_id_key";
-- DropIndex
ALTER TABLE "projects_github_project_configs" DROP CONSTRAINT IF EXISTS "projects_github_project_configs_tenant_id_project_id_key";
DROP INDEX IF EXISTS "projects_github_project_configs_tenant_id_project_id_key";
-- DropIndex
ALTER TABLE "projects_project_billing" DROP CONSTRAINT IF EXISTS "projects_project_billing_project_id_key";
DROP INDEX IF EXISTS "projects_project_billing_project_id_key";
-- AlterTable
ALTER TABLE "projects_github_project_configs" DROP CONSTRAINT "projects_github_project_configs_pkey",
ADD CONSTRAINT "projects_github_project_configs_pkey" PRIMARY KEY ("tenant_id", "project_id");

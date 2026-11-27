-- Phase 4 item 3: enforce NOT NULL on columns the lifecycle always fills.
--
-- The two nullable `tenant_id` columns (`projects_ai_model_aliases.tenant_id`,
-- `projects_ai_model_observations.tenant_id`) and `guidance_artifacts.organization_id`
-- remain nullable on purpose: global/platform records carry NULL and are enforced by
-- `projects_ai_alias_scope_check`, `projects_ai_observation_identity_check`, and
-- `guidance_artifacts_tenant_check`.
--
-- Rehearsal dump (24 November): 0 NULL rows in all three columns below.

UPDATE "projects_plan_revisions"
   SET "drafted_by_kind" = 'user'
 WHERE "drafted_by_kind" IS NULL;
ALTER TABLE "projects_plan_revisions"
  ALTER COLUMN "drafted_by_kind" SET NOT NULL;

ALTER TABLE "projects_plan_revisions" DROP CONSTRAINT IF EXISTS "projects_plan_revisions_drafted_by_kind_check";
ALTER TABLE "projects_plan_revisions" ADD CONSTRAINT "projects_plan_revisions_drafted_by_kind_check"
  CHECK ("drafted_by_kind" IN ('user', 'execution')) NOT VALID;
ALTER TABLE "projects_plan_revisions" VALIDATE CONSTRAINT "projects_plan_revisions_drafted_by_kind_check";

UPDATE "projects_docs_sections"
   SET "content_format" = 'markdown'
 WHERE "content_format" IS NULL;
ALTER TABLE "projects_docs_sections"
  ALTER COLUMN "content_format" SET DEFAULT 'markdown',
  ALTER COLUMN "content_format" SET NOT NULL;

UPDATE "projects_docs_revision_sections"
   SET "content_format" = 'markdown'
 WHERE "content_format" IS NULL;
ALTER TABLE "projects_docs_revision_sections"
  ALTER COLUMN "content_format" SET DEFAULT 'markdown',
  ALTER COLUMN "content_format" SET NOT NULL;

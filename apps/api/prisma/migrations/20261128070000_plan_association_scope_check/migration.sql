-- Phase 4 item 6 follow-up: the new scope_target_type column gets its CHECK from
-- planSupersedeTargetTypeSchema (src/db/state-checks.ts).

ALTER TABLE "projects_plan_associations" DROP CONSTRAINT IF EXISTS "projects_plan_associations_scope_target_type_check";
ALTER TABLE "projects_plan_associations" ADD CONSTRAINT "projects_plan_associations_scope_target_type_check"
  CHECK ("scope_target_type" IS NULL OR "scope_target_type" IN ('project', 'issue', 'goal')) NOT VALID;
ALTER TABLE "projects_plan_associations" VALIDATE CONSTRAINT "projects_plan_associations_scope_target_type_check";

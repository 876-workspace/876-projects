BEGIN;

-- The Milestone to Goal rename left database-owned checks and stored values
-- behind. Prisma does not model checks, so replace them here.
ALTER TABLE "projects_followers" DROP CONSTRAINT "projects_followers_subject_chk";
ALTER TABLE "projects_custom_module_links" DROP CONSTRAINT "projects_cmodl_target_chk";
ALTER TABLE "projects_project_billing" DROP CONSTRAINT "projects_project_billing_method_chk";

UPDATE "projects_followers" SET "subject_type" = 'goal' WHERE "subject_type" = 'milestone';
UPDATE "projects_custom_module_links" SET "target_type" = 'goal' WHERE "target_type" = 'milestone';
UPDATE "projects_project_billing" SET "billing_method" = 'goal-based' WHERE "billing_method" = 'milestone-based';

ALTER TABLE "projects_followers" ADD CONSTRAINT "projects_followers_subject_chk"
  CHECK ("subject_type" IN ('project', 'goal', 'work-item'));
ALTER TABLE "projects_custom_module_links" ADD CONSTRAINT "projects_cmodl_target_chk"
  CHECK ("target_type" IN ('record', 'work-item', 'project', 'goal'));
ALTER TABLE "projects_project_billing" ADD CONSTRAINT "projects_project_billing_method_chk"
  CHECK ("billing_method" IN ('non-billable', 'fixed-fee', 'time-and-materials', 'hourly', 'goal-based'));

-- Layouts and software links have no check, but the code reads only 'goal'.
-- A scope keeps one default layout: the Goal default wins over a Milestone one.
UPDATE "projects_layouts" old SET "is_default" = false
WHERE old."entity" = 'milestone' AND old."is_default" AND old."deleted_at" IS NULL
  AND EXISTS (
    SELECT 1 FROM "projects_layouts" kept
    WHERE kept."tenant_id" = old."tenant_id" AND kept."entity" = 'goal'
      AND kept."is_default" AND kept."deleted_at" IS NULL
      AND kept."work_item_type_id" IS NOT DISTINCT FROM old."work_item_type_id"
  );
UPDATE "projects_layouts" SET "entity" = 'goal' WHERE "entity" = 'milestone';

DELETE FROM "projects_software_entity_links" old
WHERE old."subject_type" = 'milestone'
  AND EXISTS (
    SELECT 1 FROM "projects_software_entity_links" kept
    WHERE kept."entity_id" = old."entity_id" AND kept."subject_type" = 'goal'
      AND kept."subject_id" = old."subject_id" AND kept."relation" = old."relation"
  );
UPDATE "projects_software_entity_links" SET "subject_type" = 'goal' WHERE "subject_type" = 'milestone';

COMMIT;

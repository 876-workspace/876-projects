BEGIN;

ALTER TABLE "projects_automation_rules" ADD COLUMN "date_offset" JSONB;
ALTER TABLE "projects_automation_rules" ADD CONSTRAINT "projects_arules_date_offset_kind_chk"
  CHECK (("trigger" = 'date-offset') = ("date_offset" IS NOT NULL));

CREATE INDEX "projects_issues_schedule_due_idx"
  ON "projects_issues" ("tenant_id", "due_date", "id")
  WHERE "due_date" IS NOT NULL AND "deleted_at" IS NULL AND "archived_at" IS NULL
    AND "completed_at" IS NULL AND "canceled_at" IS NULL;
CREATE INDEX "projects_issues_schedule_start_idx"
  ON "projects_issues" ("tenant_id", "planned_start_date", "id")
  WHERE "planned_start_date" IS NOT NULL AND "deleted_at" IS NULL AND "archived_at" IS NULL
    AND "completed_at" IS NULL AND "canceled_at" IS NULL;
CREATE INDEX "projects_issues_schedule_finish_idx"
  ON "projects_issues" ("tenant_id", "planned_finish_date", "id")
  WHERE "planned_finish_date" IS NOT NULL AND "deleted_at" IS NULL AND "archived_at" IS NULL
    AND "completed_at" IS NULL AND "canceled_at" IS NULL;
CREATE INDEX "projects_goals_schedule_start_idx"
  ON "projects_goals" ("tenant_id", "start_date", "id")
  WHERE "start_date" IS NOT NULL AND "deleted_at" IS NULL AND "completed_at" IS NULL;
CREATE INDEX "projects_goals_schedule_target_idx"
  ON "projects_goals" ("tenant_id", "target_date", "id")
  WHERE "target_date" IS NOT NULL AND "deleted_at" IS NULL AND "completed_at" IS NULL;

CREATE INDEX "projects_projects_schedule_start_idx"
  ON "projects_projects" ("tenant_id", "start_date", "id")
  WHERE "start_date" IS NOT NULL AND "archived_at" IS NULL;
CREATE INDEX "projects_projects_schedule_target_idx"
  ON "projects_projects" ("tenant_id", "target_date", "id")
  WHERE "target_date" IS NOT NULL AND "archived_at" IS NULL;

COMMIT;

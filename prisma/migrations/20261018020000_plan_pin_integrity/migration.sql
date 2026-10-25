-- Extraction preserves pin values. Retarget the surviving Wiki FK only
-- after backfill; validate every pin before allowing the switch to ship.
CREATE UNIQUE INDEX "projects_plan_revisions_id_plan_id_key" ON "projects_plan_revisions"("id", "plan_id");
ALTER TABLE "projects_run_tasks" DROP CONSTRAINT IF EXISTS "projects_run_tasks_plan_page_id_fkey";
ALTER TABLE "projects_run_tasks" ADD CONSTRAINT "projects_run_tasks_plan_page_id_fkey"
  FOREIGN KEY ("plan_page_id") REFERENCES "projects_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects_runs" ADD CONSTRAINT "projects_runs_plan_page_id_fkey"
  FOREIGN KEY ("plan_page_id") REFERENCES "projects_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects_runs" ADD CONSTRAINT "projects_runs_plan_revision_id_plan_page_id_fkey"
  FOREIGN KEY ("plan_revision_id", "plan_page_id") REFERENCES "projects_plan_revisions"("id", "plan_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects_runs" ADD CONSTRAINT "projects_runs_plan_revision_requires_plan"
  CHECK ("plan_revision_id" IS NULL OR "plan_page_id" IS NOT NULL);
ALTER TABLE "projects_run_plan_adoptions" ADD CONSTRAINT "projects_run_plan_adoptions_plan_page_id_fkey"
  FOREIGN KEY ("plan_page_id") REFERENCES "projects_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects_run_plan_adoptions" ADD CONSTRAINT "projects_run_plan_adoptions_plan_revision_id_plan_page_id_fkey"
  FOREIGN KEY ("plan_revision_id", "plan_page_id") REFERENCES "projects_plan_revisions"("id", "plan_id") ON DELETE RESTRICT ON UPDATE CASCADE;

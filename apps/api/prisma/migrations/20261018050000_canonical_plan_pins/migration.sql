-- One canonical Plans contract. Pin values and revision identities are unchanged.
ALTER TABLE "projects_runs" RENAME COLUMN "plan_page_id" TO "plan_id";
ALTER TABLE "projects_run_tasks" RENAME COLUMN "plan_page_id" TO "plan_id";
ALTER TABLE "projects_run_plan_adoptions" RENAME COLUMN "plan_page_id" TO "plan_id";
ALTER TABLE "projects_runs" RENAME CONSTRAINT "projects_runs_plan_page_id_fkey" TO "projects_runs_plan_id_fkey";
ALTER TABLE "projects_runs" RENAME CONSTRAINT "projects_runs_plan_revision_id_plan_page_id_fkey" TO "projects_runs_plan_revision_id_plan_id_fkey";
ALTER TABLE "projects_run_tasks" RENAME CONSTRAINT "projects_run_tasks_plan_page_id_fkey" TO "projects_run_tasks_plan_id_fkey";
ALTER TABLE "projects_run_plan_adoptions" RENAME CONSTRAINT "projects_run_plan_adoptions_plan_page_id_fkey" TO "projects_run_plan_adoptions_plan_id_fkey";
ALTER TABLE "projects_run_plan_adoptions" RENAME CONSTRAINT "projects_run_plan_adoptions_plan_revision_id_plan_page_id_fkey" TO "projects_run_plan_adoptions_plan_revision_id_plan_id_fkey";
ALTER INDEX "projects_runs_tenant_id_plan_page_id_plan_revision_id_idx" RENAME TO "projects_runs_tenant_id_plan_id_plan_revision_id_idx";

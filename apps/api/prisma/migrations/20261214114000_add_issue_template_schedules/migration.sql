CREATE TABLE "projects_issue_template_schedules" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "template_id" TEXT NOT NULL,
  "template_version" INTEGER NOT NULL CHECK ("template_version" > 0),
  "project_id" TEXT NOT NULL,
  "created_by_user_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "interval" TEXT NOT NULL CHECK ("interval" IN ('daily', 'weekly')),
  "next_run_at" BIGINT NOT NULL,
  "retry_after" BIGINT NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'active' CHECK ("status" IN ('active', 'paused')),
  "last_run_at" BIGINT,
  "last_issue_id" TEXT,
  "suspended_reason" TEXT,
  CONSTRAINT "projects_tpl_sched_template_fkey" FOREIGN KEY ("tenant_id", "template_id")
    REFERENCES "projects_project_templates" ("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_tpl_sched_project_fkey" FOREIGN KEY ("tenant_id", "project_id")
    REFERENCES "projects_projects" ("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "projects_tpl_sched_due_idx"
  ON "projects_issue_template_schedules" ("status", "next_run_at", "id");

CREATE INDEX "projects_tpl_sched_project_idx"
  ON "projects_issue_template_schedules" ("tenant_id", "project_id", "template_id");

CREATE INDEX "projects_tpl_sched_template_idx"
  ON "projects_issue_template_schedules" ("tenant_id", "template_id");

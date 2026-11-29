ALTER TABLE "projects_executions" ADD COLUMN "assigned_issue_id" TEXT;
ALTER TABLE "projects_executions" ADD CONSTRAINT "projects_executions_assigned_issue_id_fkey" FOREIGN KEY ("assigned_issue_id") REFERENCES "projects_issues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

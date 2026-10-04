ALTER TABLE "projects_implementation_briefs"
  ADD COLUMN "authored_by_execution_id" TEXT,
  ADD COLUMN "authored_by_user_id" TEXT;
ALTER TABLE "projects_wiki_revisions" ADD COLUMN "author_execution_id" TEXT;
ALTER TABLE "projects_implementation_briefs" ADD CONSTRAINT "projects_implementation_briefs_authored_by_execution_id_fkey"
  FOREIGN KEY ("authored_by_execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_wiki_revisions" ADD CONSTRAINT "projects_wiki_revisions_author_execution_id_fkey"
  FOREIGN KEY ("author_execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "projects_implementation_briefs_tenant_id_authored_by_execution_id_idx"
  ON "projects_implementation_briefs"("tenant_id", "authored_by_execution_id");
CREATE INDEX "projects_wiki_revisions_tenant_id_author_execution_id_idx"
  ON "projects_wiki_revisions"("tenant_id", "author_execution_id");
CREATE INDEX "projects_wiki_pages_tenant_id_implementation_run_id_updated_at_idx"
  ON "projects_wiki_pages"("tenant_id", "implementation_run_id", "updated_at");

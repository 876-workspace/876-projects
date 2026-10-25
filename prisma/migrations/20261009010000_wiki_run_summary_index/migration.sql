CREATE INDEX "projects_wiki_pages_run_summary_idx"
ON "projects_wiki_pages"("tenant_id", "project_id", "implementation_run_id", "updated_at", "id");

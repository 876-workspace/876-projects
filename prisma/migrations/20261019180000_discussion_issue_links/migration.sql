CREATE TABLE "projects_discussion_issue_links" (
  "tenant_id" TEXT NOT NULL,
  "discussion_id" TEXT NOT NULL,
  "issue_id" TEXT NOT NULL,
  CONSTRAINT "projects_discussion_issue_links_pkey" PRIMARY KEY ("discussion_id", "issue_id"),
  CONSTRAINT "projects_discussion_issue_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_discussion_issue_links_discussion_id_fkey" FOREIGN KEY ("discussion_id") REFERENCES "projects_discussions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_discussion_issue_links_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "projects_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "projects_discussion_issue_links_tenant_id_issue_id_idx" ON "projects_discussion_issue_links"("tenant_id", "issue_id");

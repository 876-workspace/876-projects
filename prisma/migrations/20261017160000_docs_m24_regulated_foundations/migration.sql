-- M24 regulated-mode foundations: schema support only, no behavior.
-- Projects gain a Docs rigor level and a human sign-off policy; release
-- baselines freeze named page revisions. Traces-to relations reuse the
-- existing projects_docs_page_links table with relation 'traces-to'.
ALTER TABLE "projects_project_development_policies" ADD COLUMN "docs_rigor" TEXT NOT NULL DEFAULT 'lightweight';
ALTER TABLE "projects_project_development_policies" ADD COLUMN "docs_signoff_policy" TEXT NOT NULL DEFAULT 'off';

CREATE TABLE "projects_docs_baselines" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "tag" TEXT NOT NULL,
  "created_by_kind" TEXT,
  "created_by_id" TEXT,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "projects_docs_baselines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_docs_baselines_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_docs_baselines_tenant_id_project_id_tag_key" UNIQUE ("tenant_id", "project_id", "tag")
);

CREATE TABLE "projects_docs_baseline_entries" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "baseline_id" TEXT NOT NULL,
  "page_id" TEXT NOT NULL,
  "revision_id" TEXT NOT NULL,
  CONSTRAINT "projects_docs_baseline_entries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_docs_baseline_entries_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_docs_baseline_entries_baseline_id_fkey" FOREIGN KEY ("baseline_id") REFERENCES "projects_docs_baselines" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_docs_baseline_entries_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "projects_docs_pages" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_docs_baseline_entries_baseline_id_page_id_key" UNIQUE ("baseline_id", "page_id")
);

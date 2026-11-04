-- M2 migration-discovered fields, hand-written (see the restore migration:
-- never derive migration SQL from the live database).
-- Adds plan columns to docs pages, rich-content columns to sections, and the
-- docs page-link table that preserves Wiki associations.

ALTER TABLE "projects_docs_pages" ADD COLUMN "plan_kind" TEXT;
ALTER TABLE "projects_docs_pages" ADD COLUMN "plan_status" TEXT;
ALTER TABLE "projects_docs_pages" ADD COLUMN "plan_source_ref" TEXT;
ALTER TABLE "projects_docs_pages" ADD COLUMN "plan_summary" TEXT;

ALTER TABLE "projects_docs_sections" ADD COLUMN "content_format" TEXT;
ALTER TABLE "projects_docs_sections" ADD COLUMN "content_json" JSONB;

ALTER TABLE "projects_docs_revision_sections" ADD COLUMN "content_format" TEXT;
ALTER TABLE "projects_docs_revision_sections" ADD COLUMN "content_json" JSONB;

CREATE TABLE "projects_docs_page_links" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "page_id" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_page_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_docs_page_links_page_id_target_type_target_id_relation_key" ON "projects_docs_page_links"("page_id", "target_type", "target_id", "relation");
CREATE INDEX "projects_docs_page_links_tenant_id_project_id_target_type_target_id_idx" ON "projects_docs_page_links"("tenant_id", "project_id", "target_type", "target_id");
CREATE INDEX "projects_docs_page_links_tenant_id_page_id_idx" ON "projects_docs_page_links"("tenant_id", "page_id");

ALTER TABLE "projects_docs_page_links" ADD CONSTRAINT "projects_docs_page_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_docs_page_links" ADD CONSTRAINT "projects_docs_page_links_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_docs_page_links" ADD CONSTRAINT "projects_docs_page_links_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

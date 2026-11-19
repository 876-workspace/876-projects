-- AlterTable
ALTER TABLE "projects_docs_pages"
  ADD COLUMN "archived_at" TIMESTAMP(3),
  ADD COLUMN "archived_by" TEXT;

-- CreateIndex
CREATE INDEX "projects_docs_pages_tenant_id_project_id_archived_at_idx" ON "projects_docs_pages"("tenant_id", "project_id", "archived_at");

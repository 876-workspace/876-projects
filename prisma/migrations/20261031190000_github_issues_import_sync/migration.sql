-- AlterTable
ALTER TABLE "projects_external_work_item_links" ADD COLUMN "sync_direction" TEXT NOT NULL DEFAULT 'off';
ALTER TABLE "projects_external_work_item_links" ADD COLUMN "last_inbound_hash" TEXT;
ALTER TABLE "projects_external_work_item_links" ADD COLUMN "last_outbound_hash" TEXT;
ALTER TABLE "projects_external_work_item_links" ADD COLUMN "conflict_at" BIGINT;

-- AlterTable
ALTER TABLE "projects_github_project_configs" ADD COLUMN "sync_policies" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "projects_github_project_configs" ADD COLUMN "status_mappings" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "projects_external_comment_links" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "comment_id" TEXT NOT NULL,
    "github_comment_id" TEXT NOT NULL,
    "body_hash" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_external_comment_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_external_comment_links_tenant_id_comment_id_key" ON "projects_external_comment_links"("tenant_id", "comment_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_external_comment_links_tenant_id_github_comment_id_key" ON "projects_external_comment_links"("tenant_id", "github_comment_id");

-- CreateIndex
CREATE INDEX "projects_external_comment_links_tenant_id_comment_id_idx" ON "projects_external_comment_links"("tenant_id", "comment_id");

-- AddForeignKey
ALTER TABLE "projects_external_comment_links" ADD CONSTRAINT "projects_external_comment_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_external_comment_links" ADD CONSTRAINT "projects_external_comment_links_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "projects_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "projects_import_jobs" ADD COLUMN "fetch_status" TEXT;
ALTER TABLE "projects_import_jobs" ADD COLUMN "fetch_cursor" JSONB;
ALTER TABLE "projects_import_jobs" ADD COLUMN "paused_until" BIGINT;

-- AlterTable
ALTER TABLE "projects_issues" ADD COLUMN "description_provenance" TEXT;

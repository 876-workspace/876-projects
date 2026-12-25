-- Saved list views, in the record shape of 876 Views. The older table keeps
-- reports and dashboards; scripts/copy-list-views.ts copies the list rows.

-- CreateTable
CREATE TABLE "projects_list_views" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "resource_key" TEXT NOT NULL,
    "project_id" TEXT,
    "owner_user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "definition" JSONB NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'private' CHECK ("visibility" IN ('private', 'organization')),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_list_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_list_views_tenant_id_resource_key_project_id_idx" ON "projects_list_views"("tenant_id", "resource_key", "project_id");

-- CreateIndex
CREATE INDEX "projects_list_views_tenant_id_owner_user_id_idx" ON "projects_list_views"("tenant_id", "owner_user_id");

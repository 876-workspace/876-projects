-- CreateTable projects_handover_checklist_items
CREATE TABLE "projects_handover_checklist_items" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "engagement_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "required" BOOLEAN NOT NULL DEFAULT true,
    "vault_pointer" TEXT,
    "documentation_url" TEXT,
    "projects_doc_id" TEXT,
    "storage_file_id" TEXT,
    "notes" TEXT,
    "completed_by_user_id" TEXT,
    "completed_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_handover_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_handover_checklist_items_tenant_id_key" ON "projects_handover_checklist_items"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "projects_handover_checklist_items_tenant_engagement_idx" ON "projects_handover_checklist_items"("tenant_id", "engagement_id");

-- CreateIndex
CREATE INDEX "projects_handover_items_tenant_engagement_category_idx" ON "projects_handover_checklist_items"("tenant_id", "engagement_id", "category");

-- AddForeignKey
ALTER TABLE "projects_handover_checklist_items" ADD CONSTRAINT "projects_handover_checklist_items_engagement_fkey" FOREIGN KEY ("tenant_id", "engagement_id") REFERENCES "projects_engagements"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

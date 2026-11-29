-- CreateTable
ALTER TABLE "projects_approvals" ADD COLUMN "object_identity" TEXT;

-- CreateTable
CREATE TABLE "projects_deliverables" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "engagement_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "goal_id" TEXT,
    "release_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "target_at" BIGINT,
    "acceptance_approval_id" TEXT,
    "preview_url" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_deliverables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_agreements" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "billing_customer_id" TEXT NOT NULL,
    "engagement_id" TEXT,
    "parent_agreement_id" TEXT,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "effective_at" BIGINT,
    "expires_at" BIGINT,
    "draft_doc_id" TEXT,
    "executed_file_id" TEXT,
    "executed_hash" TEXT,
    "executed_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_agreements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_document_register_entries" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "doc_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "storage_file_id" TEXT,
    "projects_doc_id" TEXT,
    "vault_pointer" TEXT,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "audience" TEXT NOT NULL DEFAULT 'internal',
    "required" BOOLEAN NOT NULL DEFAULT false,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_document_register_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_deliverables_tenant_id_key" ON "projects_deliverables"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "projects_deliverables_tenant_engagement_idx" ON "projects_deliverables"("tenant_id", "engagement_id");

-- CreateIndex
CREATE INDEX "projects_deliverables_tenant_project_idx" ON "projects_deliverables"("tenant_id", "project_id");

-- CreateIndex
CREATE INDEX "projects_deliverables_tenant_goal_idx" ON "projects_deliverables"("tenant_id", "goal_id");

-- CreateIndex
CREATE INDEX "projects_deliverables_tenant_release_idx" ON "projects_deliverables"("tenant_id", "release_id");

-- CreateIndex
CREATE INDEX "projects_deliverables_tenant_status_idx" ON "projects_deliverables"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "projects_agreements_tenant_id_key" ON "projects_agreements"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_agreements_tenant_number_key" ON "projects_agreements"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "projects_agreements_tenant_billing_customer_idx" ON "projects_agreements"("tenant_id", "billing_customer_id");

-- CreateIndex
CREATE INDEX "projects_agreements_tenant_engagement_idx" ON "projects_agreements"("tenant_id", "engagement_id");

-- CreateIndex
CREATE INDEX "projects_agreements_tenant_parent_idx" ON "projects_agreements"("tenant_id", "parent_agreement_id");

-- CreateIndex
CREATE INDEX "projects_agreements_tenant_status_idx" ON "projects_agreements"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "projects_document_register_entries_tenant_id_key" ON "projects_document_register_entries"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "projects_document_register_entries_tenant_subject_idx" ON "projects_document_register_entries"("tenant_id", "subject_type", "subject_id");

-- CreateIndex
CREATE INDEX "projects_document_register_entries_tenant_audience_idx" ON "projects_document_register_entries"("tenant_id", "audience");

-- CreateIndex
CREATE INDEX "projects_document_register_entries_tenant_status_idx" ON "projects_document_register_entries"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "projects_document_register_entries_tenant_storage_file_idx" ON "projects_document_register_entries"("tenant_id", "storage_file_id");

-- AddForeignKey
ALTER TABLE "projects_deliverables" ADD CONSTRAINT "projects_deliverables_engagement_fkey" FOREIGN KEY ("tenant_id", "engagement_id") REFERENCES "projects_engagements"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_agreements" ADD CONSTRAINT "projects_agreements_engagement_fkey" FOREIGN KEY ("tenant_id", "engagement_id") REFERENCES "projects_engagements"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_agreements" ADD CONSTRAINT "projects_agreements_parent_fkey" FOREIGN KEY ("tenant_id", "parent_agreement_id") REFERENCES "projects_agreements"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "projects_agent_executions" ADD COLUMN     "accepted_at" BIGINT,
ADD COLUMN     "accepted_by_execution_id" TEXT,
ADD COLUMN     "accepted_by_user_id" TEXT,
ADD COLUMN     "gateway_provider_key" TEXT,
ADD COLUMN     "model_provider_key" TEXT,
ADD COLUMN     "source_ref" TEXT;

-- AlterTable
ALTER TABLE "work_item_development_links" ADD COLUMN     "agent_execution_id" TEXT;

-- CreateTable
CREATE TABLE "projects_agent_execution_reports" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "execution_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'partial',
    "outcome" TEXT,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "body_markdown" TEXT NOT NULL,
    "source_ref" TEXT,
    "supersedes_report_id" TEXT,
    "submitted_at" BIGINT NOT NULL,
    "finalized_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_agent_execution_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_agent_execution_reports_tenant_id_execution_id_idx" ON "projects_agent_execution_reports"("tenant_id", "execution_id");

-- CreateIndex
CREATE INDEX "projects_agent_execution_reports_tenant_id_submitted_at_idx" ON "projects_agent_execution_reports"("tenant_id", "submitted_at");

-- CreateIndex
CREATE UNIQUE INDEX "projects_agent_execution_reports_execution_id_sequence_key" ON "projects_agent_execution_reports"("execution_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "projects_agent_execution_reports_execution_id_source_ref_key" ON "projects_agent_execution_reports"("execution_id", "source_ref");

-- CreateIndex
CREATE INDEX "projects_agent_executions_parent_execution_id_idx" ON "projects_agent_executions"("parent_execution_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_agent_executions_tenant_id_source_ref_key" ON "projects_agent_executions"("tenant_id", "source_ref");

-- AddForeignKey
ALTER TABLE "projects_agent_execution_reports" ADD CONSTRAINT "projects_agent_execution_reports_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_agent_execution_reports" ADD CONSTRAINT "projects_agent_execution_reports_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_agent_execution_reports" ADD CONSTRAINT "projects_agent_execution_reports_supersedes_report_id_fkey" FOREIGN KEY ("supersedes_report_id") REFERENCES "projects_agent_execution_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_item_development_links" ADD CONSTRAINT "work_item_development_links_agent_execution_id_fkey" FOREIGN KEY ("agent_execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

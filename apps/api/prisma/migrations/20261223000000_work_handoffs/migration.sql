-- Handoffs: Briefs given to a cloud agent, with one short-lived key. Only the
-- SHA-256 hash and the last four characters of the key are stored.

-- CreateTable
CREATE TABLE "projects_work_handoffs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "plan_id" TEXT,
    "title" TEXT NOT NULL,
    "harness_key" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "close_reason" TEXT,
    "key_hash" TEXT,
    "key_last_four" TEXT,
    "key_expires_at" BIGINT,
    "key_revoked_at" BIGINT,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "last_contact_at" BIGINT,
    "rate_window_at" BIGINT,
    "rate_count" INTEGER NOT NULL DEFAULT 0,
    "closed_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_work_handoffs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_work_handoff_items" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "handoff_id" TEXT NOT NULL,
    "brief_id" TEXT NOT NULL,
    "issue_id" TEXT,
    "position" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "execution_id" TEXT,
    "message" TEXT,
    "message_at" BIGINT,
    "started_at" BIGINT,
    "finished_at" BIGINT,
    "pull_request_url" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_work_handoff_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_work_handoffs_key_hash_key" ON "projects_work_handoffs"("key_hash");

-- CreateIndex
CREATE INDEX "projects_work_handoffs_tenant_id_status_created_at_idx" ON "projects_work_handoffs"("tenant_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "projects_work_handoffs_tenant_id_project_id_created_at_idx" ON "projects_work_handoffs"("tenant_id", "project_id", "created_at");

-- CreateIndex
CREATE INDEX "projects_work_handoffs_tenant_id_plan_id_idx" ON "projects_work_handoffs"("tenant_id", "plan_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_work_handoffs_tenant_id_id_key" ON "projects_work_handoffs"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "projects_work_handoff_items_tenant_id_handoff_id_idx" ON "projects_work_handoff_items"("tenant_id", "handoff_id");

-- CreateIndex
CREATE INDEX "projects_work_handoff_items_tenant_id_brief_id_idx" ON "projects_work_handoff_items"("tenant_id", "brief_id");

-- CreateIndex
CREATE INDEX "projects_work_handoff_items_tenant_id_issue_id_idx" ON "projects_work_handoff_items"("tenant_id", "issue_id");

-- CreateIndex
CREATE INDEX "projects_work_handoff_items_tenant_id_execution_id_idx" ON "projects_work_handoff_items"("tenant_id", "execution_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_work_handoff_items_tenant_id_id_key" ON "projects_work_handoff_items"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_work_handoff_items_handoff_id_position_key" ON "projects_work_handoff_items"("handoff_id", "position");

-- AddForeignKey
ALTER TABLE "projects_work_handoffs" ADD CONSTRAINT "projects_work_handoffs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_work_handoffs" ADD CONSTRAINT "projects_work_handoffs_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_work_handoffs" ADD CONSTRAINT "projects_work_handoffs_tenant_id_plan_id_fkey" FOREIGN KEY ("tenant_id", "plan_id") REFERENCES "projects_plans"("tenant_id", "id") ON DELETE SET NULL ("plan_id") ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_work_handoff_items" ADD CONSTRAINT "projects_work_handoff_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_work_handoff_items" ADD CONSTRAINT "projects_work_handoff_items_tenant_id_handoff_id_fkey" FOREIGN KEY ("tenant_id", "handoff_id") REFERENCES "projects_work_handoffs"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_work_handoff_items" ADD CONSTRAINT "projects_work_handoff_items_tenant_id_brief_id_fkey" FOREIGN KEY ("tenant_id", "brief_id") REFERENCES "projects_briefs"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_work_handoff_items" ADD CONSTRAINT "projects_work_handoff_items_tenant_id_issue_id_fkey" FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE SET NULL ("issue_id") ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_work_handoff_items" ADD CONSTRAINT "projects_work_handoff_items_tenant_id_execution_id_fkey" FOREIGN KEY ("tenant_id", "execution_id") REFERENCES "projects_executions"("tenant_id", "id") ON DELETE SET NULL ("execution_id") ON UPDATE CASCADE;

-- One open handoff per Brief, also under concurrent requests.
CREATE UNIQUE INDEX "projects_work_handoff_items_open_brief_key" ON "projects_work_handoff_items"("tenant_id", "brief_id")
  WHERE "status" IN ('waiting', 'working', 'blocked');

-- State vocabularies
ALTER TABLE "projects_work_handoffs"
  ADD CONSTRAINT "projects_work_handoffs_status_check" CHECK ("status" IN ('open', 'closed')),
  ADD CONSTRAINT "projects_work_handoffs_close_reason_check" CHECK ("close_reason" IN ('finished', 'closed', 'expired'));
ALTER TABLE "projects_work_handoff_items"
  ADD CONSTRAINT "projects_work_handoff_items_status_check" CHECK ("status" IN ('waiting', 'working', 'blocked', 'finished', 'released'));

-- CreateTable
CREATE TABLE "projects_delivery_events" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "step_id" TEXT,
    "brief_id" TEXT,
    "execution_id" TEXT,
    "report_id" TEXT,
    "event_type" TEXT NOT NULL,
    "actor_type" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "actor_execution_id" TEXT,
    "metadata" JSONB,
    "occurred_at" BIGINT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_delivery_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_delivery_events_tenant_id_occurred_at_idx" ON "projects_delivery_events"("tenant_id", "occurred_at");

-- CreateIndex
CREATE INDEX "projects_delivery_events_tenant_id_run_id_occurred_at_idx" ON "projects_delivery_events"("tenant_id", "run_id", "occurred_at");

-- CreateIndex
CREATE INDEX "projects_delivery_events_tenant_id_issue_id_occurred_at_idx" ON "projects_delivery_events"("tenant_id", "issue_id", "occurred_at");

-- CreateIndex
CREATE INDEX "projects_delivery_events_tenant_id_execution_id_occurred_at_idx" ON "projects_delivery_events"("tenant_id", "execution_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "projects_delivery_events" ADD CONSTRAINT "projects_delivery_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

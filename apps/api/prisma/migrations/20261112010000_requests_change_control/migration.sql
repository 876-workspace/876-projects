-- CreateTable projects_client_requests
CREATE TABLE "projects_client_requests" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "billing_customer_id" TEXT NOT NULL,
    "crm_request_id" TEXT,
    "subject" TEXT,
    "body" TEXT,
    "requester_contact_id" TEXT,
    "engagement_id" TEXT,
    "project_id" TEXT,
    "classification" TEXT NOT NULL,
    "disposition" TEXT NOT NULL DEFAULT 'pending',
    "duplicate_of_id" TEXT,
    "change_order_id" TEXT,
    "ai_assessment" JSONB,
    "decided_by_user_id" TEXT,
    "decided_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_client_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable projects_scope_baselines
CREATE TABLE "projects_scope_baselines" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "engagement_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "content_hash" TEXT NOT NULL,
    "approval_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_scope_baselines_pkey" PRIMARY KEY ("id")
);

-- CreateTable projects_change_orders
CREATE TABLE "projects_change_orders" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "engagement_id" TEXT NOT NULL,
    "from_baseline_id" TEXT NOT NULL,
    "to_baseline_id" TEXT,
    "title" TEXT NOT NULL,
    "impact" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "quote_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_change_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable projects_change_order_issues
CREATE TABLE "projects_change_order_issues" (
    "tenant_id" TEXT NOT NULL,
    "change_order_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_change_order_issues_pkey" PRIMARY KEY ("change_order_id","issue_id")
);

-- CreateTable projects_approvals
CREATE TABLE "projects_approvals" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "subject_hash" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "decision" TEXT NOT NULL DEFAULT 'pending',
    "exceptions" TEXT,
    "approver_user_id" TEXT,
    "approver_contact_id" TEXT,
    "method" TEXT,
    "evidence_file_id" TEXT,
    "requested_by_user_id" TEXT NOT NULL,
    "requested_at" BIGINT NOT NULL,
    "decided_at" BIGINT,

    CONSTRAINT "projects_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_client_requests_tenant_id_key" ON "projects_client_requests"("tenant_id", "id");
CREATE UNIQUE INDEX "projects_client_requests_tenant_number_key" ON "projects_client_requests"("tenant_id", "number");
-- PostgreSQL treats NULLs as distinct in standard unique indexes (`NULLS DISTINCT`),
-- allowing multiple direct requests (`crm_request_id IS NULL`) per tenant while
-- enforcing uniqueness on non-null `(tenant_id, crm_request_id)`.
CREATE UNIQUE INDEX "projects_client_requests_tenant_crm_request_key" ON "projects_client_requests"("tenant_id", "crm_request_id");
CREATE INDEX "projects_client_requests_tenant_customer_idx" ON "projects_client_requests"("tenant_id", "billing_customer_id");
CREATE INDEX "projects_client_requests_tenant_engagement_idx" ON "projects_client_requests"("tenant_id", "engagement_id");
CREATE INDEX "projects_client_requests_tenant_disposition_idx" ON "projects_client_requests"("tenant_id", "disposition");
CREATE INDEX "projects_client_requests_tenant_change_order_idx" ON "projects_client_requests"("tenant_id", "change_order_id");
CREATE INDEX "projects_client_requests_tenant_project_idx" ON "projects_client_requests"("tenant_id", "project_id");

CREATE UNIQUE INDEX "projects_scope_baselines_tenant_id_key" ON "projects_scope_baselines"("tenant_id", "id");
CREATE UNIQUE INDEX "projects_scope_baselines_tenant_engagement_seq_key" ON "projects_scope_baselines"("tenant_id", "engagement_id", "sequence");
CREATE INDEX "projects_scope_baselines_tenant_engagement_idx" ON "projects_scope_baselines"("tenant_id", "engagement_id");

CREATE UNIQUE INDEX "projects_change_orders_tenant_id_key" ON "projects_change_orders"("tenant_id", "id");
CREATE UNIQUE INDEX "projects_change_orders_tenant_number_key" ON "projects_change_orders"("tenant_id", "number");
CREATE INDEX "projects_change_orders_tenant_engagement_idx" ON "projects_change_orders"("tenant_id", "engagement_id");
CREATE INDEX "projects_change_orders_tenant_status_idx" ON "projects_change_orders"("tenant_id", "status");
CREATE INDEX "projects_change_orders_tenant_from_baseline_idx" ON "projects_change_orders"("tenant_id", "from_baseline_id");

CREATE INDEX "projects_change_order_issues_tenant_issue_idx" ON "projects_change_order_issues"("tenant_id", "issue_id");
CREATE INDEX "projects_change_order_issues_tenant_co_idx" ON "projects_change_order_issues"("tenant_id", "change_order_id");

CREATE UNIQUE INDEX "projects_approvals_tenant_id_key" ON "projects_approvals"("tenant_id", "id");
CREATE INDEX "projects_approvals_tenant_subject_idx" ON "projects_approvals"("tenant_id", "subject_type", "subject_id");
CREATE INDEX "projects_approvals_tenant_decision_idx" ON "projects_approvals"("tenant_id", "decision");

-- AddForeignKey
ALTER TABLE "projects_client_requests" ADD CONSTRAINT "projects_client_requests_engagement_fkey" FOREIGN KEY ("tenant_id", "engagement_id") REFERENCES "projects_engagements"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects_client_requests" ADD CONSTRAINT "projects_client_requests_change_order_fkey" FOREIGN KEY ("tenant_id", "change_order_id") REFERENCES "projects_change_orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects_client_requests" ADD CONSTRAINT "projects_client_requests_duplicate_of_fkey" FOREIGN KEY ("tenant_id", "duplicate_of_id") REFERENCES "projects_client_requests"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "projects_scope_baselines" ADD CONSTRAINT "projects_scope_baselines_engagement_fkey" FOREIGN KEY ("tenant_id", "engagement_id") REFERENCES "projects_engagements"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "projects_change_orders" ADD CONSTRAINT "projects_change_orders_engagement_fkey" FOREIGN KEY ("tenant_id", "engagement_id") REFERENCES "projects_engagements"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects_change_orders" ADD CONSTRAINT "projects_change_orders_from_baseline_fkey" FOREIGN KEY ("tenant_id", "from_baseline_id") REFERENCES "projects_scope_baselines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects_change_orders" ADD CONSTRAINT "projects_change_orders_to_baseline_fkey" FOREIGN KEY ("tenant_id", "to_baseline_id") REFERENCES "projects_scope_baselines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "projects_change_order_issues" ADD CONSTRAINT "projects_change_order_issues_change_order_fkey" FOREIGN KEY ("tenant_id", "change_order_id") REFERENCES "projects_change_orders"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

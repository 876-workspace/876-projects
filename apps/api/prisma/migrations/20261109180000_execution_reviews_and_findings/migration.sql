-- CreateTable
CREATE TABLE "projects_execution_reviews" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "execution_id" TEXT NOT NULL,
    "source_report_id" TEXT,
    "reviewer_user_id" TEXT,
    "reviewer_execution_id" TEXT,
    "verdict" TEXT NOT NULL,
    "summary_markdown" TEXT NOT NULL DEFAULT '',
    "reviewed_revision" TEXT,
    "reviewed_criteria" JSONB NOT NULL DEFAULT '[]',
    "verification_ids" JSONB NOT NULL DEFAULT '[]',
    "brief_content_hash" TEXT,
    "provenance" TEXT NOT NULL DEFAULT 'manual',
    "source_ref" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_execution_reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_execution_reviews_verdict_check" CHECK ("verdict" IN ('accepted','changes_requested','blocked','inconclusive')),
    CONSTRAINT "projects_execution_reviews_provenance_check" CHECK ("provenance" IN ('manual','machine','imported'))
);

-- CreateTable
CREATE TABLE "projects_review_findings" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "review_id" TEXT NOT NULL,
    "execution_id" TEXT NOT NULL,
    "brief_id" TEXT,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description_markdown" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "cause" TEXT NOT NULL DEFAULT 'unknown',
    "attribution" TEXT NOT NULL DEFAULT 'unknown',
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "criterion_id" TEXT,
    "provenance" TEXT NOT NULL DEFAULT 'manual',
    "escaped" BOOLEAN NOT NULL DEFAULT false,
    "linked_issue_id" TEXT,
    "dismiss_reason" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_review_findings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_review_findings_severity_check" CHECK ("severity" IN ('critical','major','minor','suggestion')),
    CONSTRAINT "projects_review_findings_status_check" CHECK ("status" IN ('open','addressed','verified','dismissed')),
    CONSTRAINT "projects_review_findings_cause_check" CHECK ("cause" IN ('implementation','brief_ambiguity','environment','preexisting','review_error','unknown')),
    CONSTRAINT "projects_review_findings_attribution_check" CHECK ("attribution" IN ('confirmed','probable','unknown')),
    CONSTRAINT "projects_review_findings_provenance_check" CHECK ("provenance" IN ('manual','machine','imported')),
    CONSTRAINT "projects_review_findings_dismiss_reason_check" CHECK ("dismiss_reason" IS NULL OR "dismiss_reason" IN ('review_error','out_of_scope','accepted_risk','duplicate'))
);

-- CreateTable
CREATE TABLE "projects_finding_remediations" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "finding_id" TEXT NOT NULL,
    "correction_task_id" TEXT,
    "execution_id" TEXT,
    "verification_id" TEXT,
    "outcome" TEXT NOT NULL,
    "note_markdown" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_finding_remediations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_finding_remediations_outcome_check" CHECK ("outcome" IN ('attempted','addressed','verified','unsuccessful','not_applicable'))
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_execution_reviews_tenant_id_source_ref_key" ON "projects_execution_reviews"("tenant_id", "source_ref");
CREATE INDEX "projects_execution_reviews_tenant_id_execution_id_idx" ON "projects_execution_reviews"("tenant_id", "execution_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_review_findings_review_id_position_key" ON "projects_review_findings"("review_id", "position");
CREATE INDEX "projects_review_findings_tenant_id_execution_id_idx" ON "projects_review_findings"("tenant_id", "execution_id");
CREATE INDEX "projects_review_findings_tenant_id_status_idx" ON "projects_review_findings"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "projects_finding_remediations_tenant_id_finding_id_idx" ON "projects_finding_remediations"("tenant_id", "finding_id");

-- AddForeignKey
ALTER TABLE "projects_execution_reviews" ADD CONSTRAINT "projects_execution_reviews_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_execution_reviews" ADD CONSTRAINT "projects_execution_reviews_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "projects_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_review_findings" ADD CONSTRAINT "projects_review_findings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_review_findings" ADD CONSTRAINT "projects_review_findings_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "projects_execution_reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_finding_remediations" ADD CONSTRAINT "projects_finding_remediations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_finding_remediations" ADD CONSTRAINT "projects_finding_remediations_finding_id_fkey" FOREIGN KEY ("finding_id") REFERENCES "projects_review_findings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_finding_remediations" ADD CONSTRAINT "projects_finding_remediations_correction_task_id_fkey" FOREIGN KEY ("correction_task_id") REFERENCES "projects_run_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_finding_remediations" ADD CONSTRAINT "projects_finding_remediations_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "projects_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_finding_remediations" ADD CONSTRAINT "projects_finding_remediations_verification_id_fkey" FOREIGN KEY ("verification_id") REFERENCES "projects_verifications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

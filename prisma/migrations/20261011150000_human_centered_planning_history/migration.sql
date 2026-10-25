ALTER TABLE "projects_milestones"
ADD COLUMN "summary" VARCHAR(280);

ALTER TABLE "projects_implementation_briefs"
ADD COLUMN "predecessor_brief_id" TEXT,
ADD COLUMN "lineage_kind" TEXT,
ADD COLUMN "continuation_reason" TEXT,
ADD COLUMN "issued_at" BIGINT,
ADD COLUMN "closed_at" BIGINT;

ALTER TABLE "projects_agent_executions"
ADD COLUMN "brief_content_hash" TEXT;

CREATE TABLE "projects_implementation_run_plan_adoptions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "plan_page_id" TEXT NOT NULL,
    "plan_revision_id" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "reason" TEXT,
    "step_id" TEXT,
    "execution_id" TEXT,
    "adopted_by_user_id" TEXT,
    "adopted_by_execution_id" TEXT,
    "adopted_at" BIGINT NOT NULL,
    CONSTRAINT "projects_implementation_run_plan_adoptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "projects_phase_reconciliation_mappings" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "legacy_milestone_id" TEXT NOT NULL,
    "batch_id" TEXT NOT NULL,
    "classification" TEXT NOT NULL,
    "destination_kind" TEXT,
    "destination_ids" JSONB,
    "moved_issue_ids" JSONB,
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "reviewed_by_user_id" TEXT,
    "applied_at" BIGINT,
    "audit_note" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_phase_reconciliation_mappings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_run_plan_adoptions_run_sequence_key"
ON "projects_implementation_run_plan_adoptions"("run_id", "sequence");
CREATE INDEX "projects_run_plan_adoptions_tenant_run_sequence_idx"
ON "projects_implementation_run_plan_adoptions"("tenant_id", "run_id", "sequence");
CREATE UNIQUE INDEX "projects_phase_reconciliation_tenant_legacy_key"
ON "projects_phase_reconciliation_mappings"("tenant_id", "legacy_milestone_id");
CREATE INDEX "projects_phase_reconciliation_tenant_batch_status_idx"
ON "projects_phase_reconciliation_mappings"("tenant_id", "batch_id", "status");
CREATE INDEX "projects_implementation_briefs_tenant_id_predecessor_brief_id_idx"
ON "projects_implementation_briefs"("tenant_id", "predecessor_brief_id");

ALTER TABLE "projects_implementation_run_plan_adoptions"
ADD CONSTRAINT "projects_implementation_run_plan_adoptions_tenant_id_fkey"
FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_run_plan_adoptions"
ADD CONSTRAINT "projects_implementation_run_plan_adoptions_run_id_fkey"
FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_phase_reconciliation_mappings"
ADD CONSTRAINT "projects_phase_reconciliation_mappings_tenant_id_fkey"
FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_briefs"
ADD CONSTRAINT "projects_implementation_briefs_predecessor_brief_id_fkey"
FOREIGN KEY ("predecessor_brief_id") REFERENCES "projects_implementation_briefs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "projects_implementation_run_plan_adoptions"
    ("id", "tenant_id", "run_id", "sequence", "plan_page_id", "plan_revision_id", "relation", "adopted_at")
SELECT
    'rpa_' || replace(gen_random_uuid()::text, '-', ''),
    "tenant_id",
    "id",
    1,
    "plan_page_id",
    "plan_revision_id",
    'initial',
    COALESCE("started_at", "created_at")
FROM "projects_implementation_runs"
WHERE "plan_page_id" IS NOT NULL AND "plan_revision_id" IS NOT NULL;

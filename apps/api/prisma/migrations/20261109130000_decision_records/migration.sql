-- AlterTable
ALTER TABLE "projects_decisions"
    ADD COLUMN "project_id" TEXT,
    ADD COLUMN "number" INTEGER,
    ADD COLUMN "context_markdown" TEXT NOT NULL DEFAULT '',
    ADD COLUMN "alternatives" JSONB NOT NULL DEFAULT '[]',
    ADD COLUMN "consequences_markdown" TEXT NOT NULL DEFAULT '',
    ADD COLUMN "verification_markdown" TEXT NOT NULL DEFAULT '',
    ADD COLUMN "decided_at" BIGINT,
    ADD COLUMN "decided_by_user_id" TEXT,
    ADD COLUMN "decided_by_execution_id" TEXT,
    ADD COLUMN "provenance" TEXT NOT NULL DEFAULT 'native',
    ADD COLUMN "source_ref" TEXT,
    ADD COLUMN "current_revision" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "projects_decision_revisions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "decision_id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "decision_markdown" TEXT NOT NULL,
    "rationale_markdown" TEXT NOT NULL,
    "context_markdown" TEXT NOT NULL,
    "alternatives" JSONB NOT NULL,
    "consequences_markdown" TEXT NOT NULL,
    "verification_markdown" TEXT NOT NULL,
    "note" TEXT,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_decision_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_decision_references" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "decision_id" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "target_block_id" TEXT NOT NULL DEFAULT '',
    "relation" TEXT NOT NULL,
    "pinned_revision" INTEGER,
    "provenance" TEXT NOT NULL DEFAULT 'native',
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_decision_references_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_decisions_tenant_id_project_id_status_idx" ON "projects_decisions"("tenant_id", "project_id", "status");
CREATE UNIQUE INDEX "projects_decision_revisions_decision_id_revision_key" ON "projects_decision_revisions"("decision_id", "revision");
CREATE INDEX "projects_decision_revisions_tenant_id_decision_id_idx" ON "projects_decision_revisions"("tenant_id", "decision_id");
CREATE UNIQUE INDEX "projects_decision_references_decision_id_target_type_target_id_target_block_id_relation_key" ON "projects_decision_references"("decision_id", "target_type", "target_id", "target_block_id", "relation");
CREATE INDEX "projects_decision_references_tenant_id_target_type_target_id_idx" ON "projects_decision_references"("tenant_id", "target_type", "target_id");

-- AddForeignKey
ALTER TABLE "projects_decision_revisions"
    ADD CONSTRAINT "projects_decision_revisions_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_decision_revisions"
    ADD CONSTRAINT "projects_decision_revisions_decision_id_fkey"
    FOREIGN KEY ("decision_id") REFERENCES "projects_decisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_decision_references"
    ADD CONSTRAINT "projects_decision_references_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_decision_references"
    ADD CONSTRAINT "projects_decision_references_decision_id_fkey"
    FOREIGN KEY ("decision_id") REFERENCES "projects_decisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: project of each Decision (run, then plan, then phase).
UPDATE "projects_decisions" d SET "project_id" = r."project_id"
  FROM "projects_runs" r WHERE d."run_id" = r."id" AND d."project_id" IS NULL;
UPDATE "projects_decisions" d SET "project_id" = p."project_id"
  FROM "projects_plans" p WHERE d."plan_id" = p."id" AND d."project_id" IS NULL;
UPDATE "projects_decisions" d SET "project_id" = ph."project_id"
  FROM "projects_plan_phases" ph WHERE d."phase_id" = ph."id" AND d."project_id" IS NULL;

-- Backfill: numbers per plan, else per project, in creation order.
UPDATE "projects_decisions" d SET "number" = n.rn FROM (
  SELECT "id", ROW_NUMBER() OVER (
    PARTITION BY COALESCE("plan_id", 'project:' || COALESCE("project_id", "tenant_id"))
    ORDER BY "created_at", "id") AS rn
  FROM "projects_decisions") n
WHERE d."id" = n."id";

-- Backfill: when accepted or rejected Decisions were decided.
UPDATE "projects_decisions" SET "decided_at" = "updated_at"
  WHERE "status" IN ('accepted', 'rejected') AND "decided_at" IS NULL;

-- Backfill: revision 1 for every Decision.
INSERT INTO "projects_decision_revisions" ("id", "tenant_id", "decision_id", "revision", "title",
  "decision_markdown", "rationale_markdown", "context_markdown", "alternatives",
  "consequences_markdown", "verification_markdown", "note", "created_by_user_id",
  "created_by_execution_id", "created_at")
SELECT 'impdecrev_' || replace(gen_random_uuid()::text, '-', ''), "tenant_id", "id", 1, "title",
  "decision_markdown", "rationale_markdown", '', '[]'::jsonb, '', '', NULL, "created_by_user_id",
  "created_by_execution_id", "created_at"
FROM "projects_decisions";

CREATE UNIQUE INDEX "projects_decisions_plan_number_key"
  ON "projects_decisions"("plan_id", "number") WHERE "plan_id" IS NOT NULL;
CREATE UNIQUE INDEX "projects_decisions_project_number_key"
  ON "projects_decisions"("project_id", "number") WHERE "plan_id" IS NULL;

-- AlterTable
ALTER TABLE "projects_briefs" ADD COLUMN     "phase_id" TEXT;

-- AlterTable
ALTER TABLE "projects_decisions" ADD COLUMN     "phase_id" TEXT,
ADD COLUMN     "plan_id" TEXT,
ALTER COLUMN "run_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "projects_plan_phases" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "objective_markdown" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'planned',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_plan_phases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_plan_phase_issues" (
    "phase_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_plan_phase_issues_pkey" PRIMARY KEY ("phase_id","issue_id")
);

-- CreateTable
CREATE TABLE "projects_phase_notes" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "phase_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body_markdown" TEXT NOT NULL,
    "issue_id" TEXT,
    "author_execution_id" TEXT,
    "author_user_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_phase_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_plan_phases_tenant_id_project_id_plan_id_idx" ON "projects_plan_phases"("tenant_id", "project_id", "plan_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_plan_phases_plan_id_number_key" ON "projects_plan_phases"("plan_id", "number");

-- CreateIndex
CREATE INDEX "projects_plan_phase_issues_tenant_id_issue_id_idx" ON "projects_plan_phase_issues"("tenant_id", "issue_id");

-- CreateIndex
CREATE INDEX "projects_phase_notes_tenant_id_phase_id_created_at_idx" ON "projects_phase_notes"("tenant_id", "phase_id", "created_at");

-- CreateIndex
CREATE INDEX "projects_briefs_tenant_id_phase_id_created_at_idx" ON "projects_briefs"("tenant_id", "phase_id", "created_at");

-- CreateIndex
CREATE INDEX "projects_decisions_tenant_id_plan_id_idx" ON "projects_decisions"("tenant_id", "plan_id");

-- CreateIndex
CREATE INDEX "projects_decisions_tenant_id_phase_id_idx" ON "projects_decisions"("tenant_id", "phase_id");

-- AddForeignKey
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_phase_id_fkey" FOREIGN KEY ("phase_id") REFERENCES "projects_plan_phases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_decisions" ADD CONSTRAINT "projects_decisions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "projects_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_decisions" ADD CONSTRAINT "projects_decisions_phase_id_fkey" FOREIGN KEY ("phase_id") REFERENCES "projects_plan_phases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_plan_phases" ADD CONSTRAINT "projects_plan_phases_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_plan_phases" ADD CONSTRAINT "projects_plan_phases_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_plan_phases" ADD CONSTRAINT "projects_plan_phases_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "projects_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_plan_phase_issues" ADD CONSTRAINT "projects_plan_phase_issues_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_plan_phase_issues" ADD CONSTRAINT "projects_plan_phase_issues_phase_id_fkey" FOREIGN KEY ("phase_id") REFERENCES "projects_plan_phases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_plan_phase_issues" ADD CONSTRAINT "projects_plan_phase_issues_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "projects_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_phase_notes" ADD CONSTRAINT "projects_phase_notes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_phase_notes" ADD CONSTRAINT "projects_phase_notes_phase_id_fkey" FOREIGN KEY ("phase_id") REFERENCES "projects_plan_phases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_phase_notes" ADD CONSTRAINT "projects_phase_notes_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "projects_issues"("id") ON DELETE SET NULL ON UPDATE CASCADE;


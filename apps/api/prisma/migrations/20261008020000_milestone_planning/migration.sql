CREATE TABLE "projects_milestone_sections" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "milestone_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body_markdown" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_milestone_sections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "projects_milestone_acceptance_criteria" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "milestone_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "verified_at" BIGINT,
    "verified_by_user_id" TEXT,
    "verified_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_milestone_acceptance_criteria_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "projects_milestone_dependencies" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "predecessor_milestone_id" TEXT NOT NULL,
    "successor_milestone_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    CONSTRAINT "projects_milestone_dependencies_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_milestone_dependencies_no_self_edge" CHECK ("predecessor_milestone_id" <> "successor_milestone_id")
);

CREATE UNIQUE INDEX "projects_milestone_sections_milestone_id_key_key" ON "projects_milestone_sections"("milestone_id", "key");
CREATE INDEX "projects_milestone_sections_tenant_id_milestone_id_position_idx" ON "projects_milestone_sections"("tenant_id", "milestone_id", "position");
CREATE INDEX "projects_milestone_acceptance_criteria_tenant_id_milestone_id_position_idx" ON "projects_milestone_acceptance_criteria"("tenant_id", "milestone_id", "position");
CREATE UNIQUE INDEX "projects_milestone_dep_tenant_pre_succ_key" ON "projects_milestone_dependencies"("tenant_id", "predecessor_milestone_id", "successor_milestone_id");
CREATE INDEX "projects_milestone_dep_tenant_pre_idx" ON "projects_milestone_dependencies"("tenant_id", "predecessor_milestone_id");
CREATE INDEX "projects_milestone_dep_tenant_succ_idx" ON "projects_milestone_dependencies"("tenant_id", "successor_milestone_id");

ALTER TABLE "projects_milestone_sections" ADD CONSTRAINT "projects_milestone_sections_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_milestone_sections" ADD CONSTRAINT "projects_milestone_sections_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "projects_milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_milestone_acceptance_criteria" ADD CONSTRAINT "projects_milestone_acceptance_criteria_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_milestone_acceptance_criteria" ADD CONSTRAINT "projects_milestone_acceptance_criteria_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "projects_milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_milestone_dependencies" ADD CONSTRAINT "projects_milestone_dependencies_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_milestone_dependencies" ADD CONSTRAINT "projects_milestone_dependencies_predecessor_milestone_id_fkey" FOREIGN KEY ("predecessor_milestone_id") REFERENCES "projects_milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_milestone_dependencies" ADD CONSTRAINT "projects_milestone_dependencies_successor_milestone_id_fkey" FOREIGN KEY ("successor_milestone_id") REFERENCES "projects_milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

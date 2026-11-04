-- CreateTable
CREATE TABLE "projects_plan_feedback" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "revision_id" TEXT NOT NULL,
    "block_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "author_user_id" TEXT NOT NULL,
    "resolved_by_revision_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_plan_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_plan_feedback_plan_id_revision_id_idx" ON "projects_plan_feedback"("plan_id", "revision_id");

-- AddForeignKey
ALTER TABLE "projects_plan_feedback" ADD CONSTRAINT "projects_plan_feedback_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_plan_feedback" ADD CONSTRAINT "projects_plan_feedback_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "projects_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_plan_feedback" ADD CONSTRAINT "projects_plan_feedback_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "projects_plan_revisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

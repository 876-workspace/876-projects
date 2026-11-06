-- CreateTable
CREATE TABLE "projects_plan_coordinators" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "execution_id" TEXT,
    "user_id" TEXT,
    "reason" TEXT NOT NULL,
    "started_at" BIGINT NOT NULL,
    "ended_at" BIGINT,

    CONSTRAINT "projects_plan_coordinators_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_plan_coordinators_tenant_id_plan_id_started_at_idx" ON "projects_plan_coordinators"("tenant_id", "plan_id", "started_at");

-- AddForeignKey
ALTER TABLE "projects_plan_coordinators" ADD CONSTRAINT "projects_plan_coordinators_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_plan_coordinators" ADD CONSTRAINT "projects_plan_coordinators_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "projects_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

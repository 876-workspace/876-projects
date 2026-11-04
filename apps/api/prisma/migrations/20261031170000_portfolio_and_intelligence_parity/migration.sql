-- CreateTable
CREATE TABLE "projects_project_dependencies" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "blocked_by_project_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "created_by_user_id" TEXT,

    CONSTRAINT "projects_project_dependencies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_project_dependencies_unique" ON "projects_project_dependencies"("tenant_id", "project_id", "blocked_by_project_id");

-- CreateIndex
CREATE INDEX "projects_project_dependencies_tenant_id_project_id_idx" ON "projects_project_dependencies"("tenant_id", "project_id");

-- CreateIndex
CREATE INDEX "projects_project_dependencies_tenant_id_blocked_by_project_id_idx" ON "projects_project_dependencies"("tenant_id", "blocked_by_project_id");

-- AddForeignKey
ALTER TABLE "projects_project_dependencies" ADD CONSTRAINT "projects_project_dependencies_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_project_dependencies" ADD CONSTRAINT "projects_project_dependencies_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_project_dependencies" ADD CONSTRAINT "projects_project_dependencies_tenant_id_blocked_by_project_id_fkey" FOREIGN KEY ("tenant_id", "blocked_by_project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Check constraint: no self link
ALTER TABLE "projects_project_dependencies" ADD CONSTRAINT "projects_project_dependencies_no_self_link" CHECK ("project_id" <> "blocked_by_project_id");

-- AlterTable Project: update cadence
ALTER TABLE "projects_projects" ADD COLUMN "update_cadence" TEXT NOT NULL DEFAULT 'off';
ALTER TABLE "projects_projects" ADD CONSTRAINT "projects_projects_update_cadence_check" CHECK ("update_cadence" IN ('off', 'weekly', 'biweekly', 'monthly'));

-- AlterTable Initiative: update cadence
ALTER TABLE "projects_initiatives" ADD COLUMN "update_cadence" TEXT NOT NULL DEFAULT 'off';
ALTER TABLE "projects_initiatives" ADD CONSTRAINT "projects_initiatives_update_cadence_check" CHECK ("update_cadence" IN ('off', 'weekly', 'biweekly', 'monthly'));

-- AlterTable Notification: dedupe_key column (idempotent ADD COLUMN IF NOT EXISTS)
ALTER TABLE "projects_notifications" ADD COLUMN IF NOT EXISTS "dedupe_key" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "projects_notifications_dedupe_key_key" ON "projects_notifications"("dedupe_key");

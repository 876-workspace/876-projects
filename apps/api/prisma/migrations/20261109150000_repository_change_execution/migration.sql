ALTER TABLE "projects_repository_changes" ADD COLUMN "execution_id" TEXT;
CREATE INDEX "projects_repository_changes_tenant_id_execution_id_idx"
  ON "projects_repository_changes"("tenant_id", "execution_id");

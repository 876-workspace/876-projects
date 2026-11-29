ALTER TABLE "projects_briefs" ADD COLUMN "size" TEXT,
  ADD COLUMN "parent_brief_id" TEXT,
  ADD COLUMN "parent_sections" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "snapshot" JSONB;
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_size_check"
  CHECK ("size" IS NULL OR "size" IN ('small', 'medium', 'large'));
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_parent_brief_id_fkey"
  FOREIGN KEY ("parent_brief_id") REFERENCES "projects_briefs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "projects_briefs_tenant_id_parent_brief_id_idx" ON "projects_briefs"("tenant_id", "parent_brief_id");
ALTER TABLE "projects_executions" ADD COLUMN "brief_snapshot" JSONB;

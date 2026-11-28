-- Phase 5: One Brief per phase with revisions and notes.
-- Unrun hand-written migration (DATABASE SAFETY).

-- Execution stores brief_revision_id instead of brief_content_hash.
ALTER TABLE "projects_executions" DROP COLUMN IF EXISTS "brief_content_hash";

-- PhaseNote records the Brief revision it was written against, optional blocker resolution, and import source_ref.
ALTER TABLE "projects_phase_notes"
  ADD COLUMN "brief_revision_id" TEXT,
  ADD COLUMN "brief_revision" INTEGER,
  ADD COLUMN "resolved_at" BIGINT,
  ADD COLUMN "source_ref" TEXT;

CREATE INDEX "projects_phase_notes_tenant_id_brief_revision_id_idx"
  ON "projects_phase_notes"("tenant_id", "brief_revision_id");

CREATE UNIQUE INDEX "projects_phase_notes_tenant_id_source_ref_key"
  ON "projects_phase_notes"("tenant_id", "source_ref");

ALTER TABLE "projects_phase_notes"
  ADD CONSTRAINT "projects_phase_notes_tenant_id_brief_revision_id_fkey"
  FOREIGN KEY ("tenant_id", "brief_revision_id")
  REFERENCES "projects_brief_revisions"("tenant_id", "id")
  ON DELETE SET NULL ("brief_revision_id") ON UPDATE CASCADE;

ALTER TABLE "projects_phase_notes"
  ADD CONSTRAINT "projects_phase_notes_brief_revision_check"
  CHECK ("brief_revision" IS NULL OR "brief_revision" >= 1);

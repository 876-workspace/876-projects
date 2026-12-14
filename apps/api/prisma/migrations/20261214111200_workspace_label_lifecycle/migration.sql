BEGIN;
ALTER TABLE "projects_labels"
  ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "archived_at" BIGINT;
CREATE INDEX "projects_labels_tenant_id_archived_at_position_idx"
  ON "projects_labels" ("tenant_id", "archived_at", "position");
COMMIT;

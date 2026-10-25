CREATE TABLE "projects_native_checklist_snapshots" (
  "id" TEXT PRIMARY KEY, "tenant_id" TEXT NOT NULL, "run_id" TEXT NOT NULL,
  "session_id" TEXT NOT NULL, "snapshot_hash" TEXT NOT NULL, "items" JSONB NOT NULL,
  "sync_status" TEXT NOT NULL, "created_at" BIGINT NOT NULL
);
CREATE UNIQUE INDEX "native_checklist_snapshot_identity" ON "projects_native_checklist_snapshots" ("tenant_id", "run_id", "session_id", "snapshot_hash");
CREATE INDEX "native_checklist_snapshot_history" ON "projects_native_checklist_snapshots" ("tenant_id", "run_id", "created_at");

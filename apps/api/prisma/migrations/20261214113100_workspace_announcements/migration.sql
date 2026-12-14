BEGIN;
CREATE TABLE "projects_workspace_announcements" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL REFERENCES "projects_tenants"("id") ON DELETE CASCADE,
  "title" TEXT,
  "message" TEXT NOT NULL,
  "tone" TEXT NOT NULL CHECK ("tone" IN ('info', 'success', 'warning', 'critical')),
  "dismissible" BOOLEAN NOT NULL DEFAULT TRUE,
  "starts_at" BIGINT NOT NULL,
  "ends_at" BIGINT,
  "withdrawn_at" BIGINT,
  "created_by" TEXT,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "workspace_announcement_valid_window" CHECK ("ends_at" IS NULL OR "ends_at" > "starts_at")
);
CREATE INDEX "projects_workspace_announcements_visible_idx"
  ON "projects_workspace_announcements" ("tenant_id", "withdrawn_at", "starts_at");
COMMIT;

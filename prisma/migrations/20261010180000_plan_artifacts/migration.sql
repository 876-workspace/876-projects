-- Immutable interactive-HTML plan artifacts. Each version is a distinct
-- Storage file; versions are never mutated so pinned Plan/Run snapshots
-- keep rendering their exact bytes after later versions publish.
CREATE TABLE "projects_plan_artifacts" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'active' CHECK ("status" IN ('active','revoked','deleted')),
  "current_version" INTEGER NOT NULL DEFAULT 0,
  "author_user_id" TEXT,
  "author_execution_id" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_plan_artifacts_tenant_id_fkey" FOREIGN KEY ("tenant_id")
    REFERENCES "projects_tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_plan_artifacts_project_id_fkey" FOREIGN KEY ("project_id")
    REFERENCES "projects_projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_plan_artifacts_tenant_id_project_id_id_key"
  ON "projects_plan_artifacts" ("tenant_id", "project_id", "id");
CREATE INDEX "projects_plan_artifacts_tenant_id_project_id_idx"
  ON "projects_plan_artifacts" ("tenant_id", "project_id");
--
CREATE TABLE "projects_plan_artifact_versions" (
  "artifact_id" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "content_hash" TEXT NOT NULL,
  "byte_size" INTEGER NOT NULL CHECK ("byte_size" > 0 AND "byte_size" <= 1048576),
  "file_id" TEXT NOT NULL,
  "fallback_text" TEXT NOT NULL,
  "searchable_summary" TEXT NOT NULL,
  "author_user_id" TEXT,
  "author_execution_id" TEXT,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "projects_plan_artifact_versions_pkey" PRIMARY KEY ("artifact_id", "version"),
  CONSTRAINT "projects_plan_artifact_versions_artifact_id_fkey" FOREIGN KEY ("artifact_id")
    REFERENCES "projects_plan_artifacts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "projects_plan_artifact_versions_tenant_id_artifact_id_idx"
  ON "projects_plan_artifact_versions" ("tenant_id", "artifact_id");

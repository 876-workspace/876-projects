ALTER TABLE "projects_docs_sections" ADD COLUMN "provenance" JSONB;
ALTER TABLE "projects_docs_revision_sections" ADD COLUMN "provenance" JSONB;
ALTER TABLE "projects_docs_revisions"
  ADD COLUMN "publication_boundary" TEXT,
  ADD COLUMN "publication_revision" TEXT;

CREATE TABLE "projects_project_sources" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenant_id" TEXT NOT NULL REFERENCES "projects_tenants"("id") ON DELETE CASCADE,
  "project_id" TEXT NOT NULL REFERENCES "projects_projects"("id") ON DELETE CASCADE,
  "key" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "root_path" TEXT,
  "vcs" JSONB,
  "package_identity" TEXT,
  "provider_connection_id" TEXT,
  "observation" JSONB NOT NULL,
  "last_observed_at" BIGINT NOT NULL
);
CREATE UNIQUE INDEX "projects_project_sources_tenant_id_project_id_key_key"
  ON "projects_project_sources"("tenant_id", "project_id", "key");
CREATE INDEX "projects_project_sources_tenant_id_project_id_idx"
  ON "projects_project_sources"("tenant_id", "project_id");

CREATE TABLE "projects_docs_reflex_states" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenant_id" TEXT NOT NULL REFERENCES "projects_tenants"("id") ON DELETE CASCADE,
  "project_id" TEXT NOT NULL REFERENCES "projects_projects"("id") ON DELETE CASCADE,
  "run_id" TEXT NOT NULL,
  "dirty" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "observation" JSONB NOT NULL,
  "metrics" JSONB NOT NULL,
  "updated_at" BIGINT NOT NULL
);
CREATE UNIQUE INDEX "projects_docs_reflex_states_tenant_id_project_id_run_id_key"
  ON "projects_docs_reflex_states"("tenant_id", "project_id", "run_id");
CREATE INDEX "projects_docs_reflex_states_tenant_id_project_id_status_idx"
  ON "projects_docs_reflex_states"("tenant_id", "project_id", "status");

CREATE TABLE "projects_docs_collector_snapshots" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "source_id" TEXT NOT NULL REFERENCES "projects_project_sources"("id") ON DELETE CASCADE,
  "collector_key" TEXT NOT NULL,
  "collector_version" TEXT NOT NULL,
  "source_path" TEXT NOT NULL,
  "trust" TEXT NOT NULL,
  "observed_revision" TEXT,
  "fingerprint" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "history" JSONB NOT NULL DEFAULT '[]',
  "collected_at" BIGINT NOT NULL
);
CREATE UNIQUE INDEX "projects_docs_collector_snapshots_scope_key"
  ON "projects_docs_collector_snapshots"("tenant_id", "project_id", "source_id", "collector_key", "source_path");
CREATE INDEX "docs_collector_project_kind_idx"
  ON "projects_docs_collector_snapshots"("tenant_id", "project_id", "collector_key");
CREATE TABLE "projects_docs_error_annotations" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "annotation" JSONB NOT NULL,
  "provenance" JSONB,
  "updated_at" BIGINT NOT NULL
);
CREATE UNIQUE INDEX "projects_docs_error_annotations_tenant_id_project_id_code_key"
  ON "projects_docs_error_annotations"("tenant_id", "project_id", "code");

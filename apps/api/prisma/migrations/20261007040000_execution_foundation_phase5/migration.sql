-- Phase 5: project-owned development tracking policy with one stable format.

CREATE TABLE "projects_project_development_policies" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "tracking_mode" TEXT NOT NULL DEFAULT 'standard',
  "plan_policy" TEXT NOT NULL DEFAULT 'on-demand',
  "native_task_sync" BOOLEAN NOT NULL DEFAULT false,
  "brief_policy" TEXT NOT NULL DEFAULT 'delegated-only',
  "report_policy" TEXT NOT NULL DEFAULT 'delegated-only',
  "verification_policy" TEXT NOT NULL DEFAULT 'recommended',
  "docs_impact_policy" TEXT NOT NULL DEFAULT 'ask-on-change',
  "child_result_visibility" TEXT NOT NULL DEFAULT 'summary',
  "repository_bootstrap_policy" TEXT NOT NULL DEFAULT 'link-if-known',
  "transcript_capture" TEXT NOT NULL DEFAULT 'off',
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_project_development_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_project_development_policies_tenant_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_project_development_policies_project_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_project_development_policies_project_id_key"
  ON "projects_project_development_policies"("project_id");
CREATE INDEX "projects_project_development_policies_tenant_tracking_idx"
  ON "projects_project_development_policies"("tenant_id", "tracking_mode");

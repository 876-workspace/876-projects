CREATE TABLE "projects_docs_project_configs" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "archetypes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "category_groups" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_docs_project_configs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_docs_project_configs_project_id_key"
  ON "projects_docs_project_configs"("project_id");
CREATE UNIQUE INDEX "projects_docs_project_configs_tenant_id_project_id_key"
  ON "projects_docs_project_configs"("tenant_id", "project_id");
ALTER TABLE "projects_docs_project_configs"
  ADD CONSTRAINT "projects_docs_project_configs_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_docs_project_configs"
  ADD CONSTRAINT "projects_docs_project_configs_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "projects_wiki_pages_tenant_id_project_id_id_key"
ON "projects_wiki_pages" ("tenant_id", "project_id", "id");

CREATE TABLE "projects_wiki_page_associations" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "page_id" TEXT NOT NULL,
  "target_type" TEXT NOT NULL CHECK ("target_type" IN ('project','phase','issue','run','software-entity','capture')),
  "target_id" TEXT NOT NULL,
  "relation" TEXT NOT NULL CHECK ("relation" IN ('context','plans','implements','documents','explains','originated-from')),
  "created_by_user_id" TEXT,
  "created_by_execution_id" TEXT,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "projects_wiki_page_associations_tenant_id_project_id_page__fkey"
    FOREIGN KEY ("tenant_id", "project_id", "page_id")
    REFERENCES "projects_wiki_pages" ("tenant_id", "project_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_wiki_page_associations_page_id_target_type_target__key"
  ON "projects_wiki_page_associations" ("page_id", "target_type", "target_id", "relation");
CREATE INDEX "projects_wiki_page_associations_tenant_id_project_id_target_idx"
  ON "projects_wiki_page_associations" ("tenant_id", "project_id", "target_type", "target_id");
CREATE INDEX "projects_wiki_page_associations_tenant_id_page_id_idx"
  ON "projects_wiki_page_associations" ("tenant_id", "page_id");

CREATE TABLE "projects_wiki_plan_metadata" (
  "page_id" TEXT PRIMARY KEY,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('exploration','project','phase-plan')),
  "status" TEXT NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft','active','superseded','completed')),
  "summary" TEXT,
  CONSTRAINT "projects_wiki_plan_metadata_page_id_fkey" FOREIGN KEY ("page_id")
    REFERENCES "projects_wiki_pages" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "projects_wiki_page_associations"
  ("id", "tenant_id", "project_id", "page_id", "target_type", "target_id", "relation", "created_at")
SELECT 'wpga_' || md5("id" || ':issue'), "tenant_id", "project_id", "id", 'issue', "issue_id",
  CASE WHEN "kind" = 'implementation-plan' THEN 'plans' ELSE 'documents' END, "created_at"
FROM "projects_wiki_pages" WHERE "issue_id" IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO "projects_wiki_page_associations"
  ("id", "tenant_id", "project_id", "page_id", "target_type", "target_id", "relation", "created_at")
SELECT 'wpga_' || md5("id" || ':run'), "tenant_id", "project_id", "id", 'run', "implementation_run_id", 'documents', "created_at"
FROM "projects_wiki_pages" WHERE "implementation_run_id" IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE TABLE "projects_wiki_plan_supersessions" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "successor_id" TEXT NOT NULL,
  "predecessor_ids" TEXT[] NOT NULL,
  "target_type" TEXT NOT NULL CHECK ("target_type" IN ('project', 'issue', 'milestone')),
  "target_id" TEXT NOT NULL,
  "reason" TEXT,
  "provenance" JSONB NOT NULL,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "projects_plan_successor_fk" FOREIGN KEY ("tenant_id", "project_id", "successor_id") REFERENCES "projects_wiki_pages" ("tenant_id", "project_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CHECK (cardinality("predecessor_ids") > 0 AND NOT ("successor_id" = ANY("predecessor_ids")))
);
CREATE INDEX "projects_plan_lineage_target_idx" ON "projects_wiki_plan_supersessions" ("tenant_id", "project_id", "target_type", "target_id");
CREATE INDEX "projects_plan_lineage_successor_idx" ON "projects_wiki_plan_supersessions" ("tenant_id", "successor_id");
CREATE UNIQUE INDEX "projects_wiki_primary_plan_target_key" ON "projects_wiki_page_associations" ("tenant_id", "project_id", "target_type", "target_id") WHERE "relation" = 'primary_plan';

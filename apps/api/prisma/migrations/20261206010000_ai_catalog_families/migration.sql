CREATE TABLE "projects_ai_model_families" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "developer_org_key" TEXT,
  "parent_key" TEXT,
  "source_key" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_ai_model_families_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "projects_ai_model_families_key_key" ON "projects_ai_model_families"("key");
CREATE INDEX "projects_ai_model_families_developer_org_key_idx" ON "projects_ai_model_families"("developer_org_key");
CREATE INDEX "projects_ai_model_families_parent_key_idx" ON "projects_ai_model_families"("parent_key");
ALTER TABLE "projects_ai_model_families" ADD CONSTRAINT "projects_ai_model_families_developer_org_key_fkey" FOREIGN KEY ("developer_org_key") REFERENCES "projects_ai_organizations"("key") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_ai_model_families" ADD CONSTRAINT "projects_ai_model_families_parent_key_fkey" FOREIGN KEY ("parent_key") REFERENCES "projects_ai_model_families"("key") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "projects_ai_model_families" ("id", "key", "name", "developer_org_key", "source_key", "created_at", "updated_at")
SELECT 'aifam_' || md5("family"), "family", initcap(replace("family", '-', ' ')), min("developer_org_key"), 'seed', min("created_at"), max("updated_at")
FROM "projects_ai_models" WHERE "family" IS NOT NULL GROUP BY "family";
ALTER TABLE "projects_ai_models" ADD COLUMN "family_key" TEXT, ADD COLUMN "description" TEXT, ADD COLUMN "knowledge_cutoff" TEXT, ADD COLUMN "open_weights" BOOLEAN, ADD COLUMN "last_updated_at" BIGINT;
UPDATE "projects_ai_models" SET "family_key" = "family";
DROP INDEX "projects_ai_models_family_idx";
ALTER TABLE "projects_ai_models" DROP COLUMN "family";
CREATE INDEX "projects_ai_models_family_key_idx" ON "projects_ai_models"("family_key");
ALTER TABLE "projects_ai_models" ADD CONSTRAINT "projects_ai_models_family_key_fkey" FOREIGN KEY ("family_key") REFERENCES "projects_ai_model_families"("key") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "projects_ai_harnesses" ADD COLUMN "effort_in_model_id" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "projects_ai_harness_models" ADD COLUMN "implied_options" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "projects_ai_catalog_sources" ADD COLUMN "etag" TEXT, ADD COLUMN "content_hash" TEXT, ADD COLUMN "last_checked_at" BIGINT;
ALTER TABLE "projects_ai_model_route_pricing" ADD COLUMN "pricing_rules" JSONB NOT NULL DEFAULT '[]', ADD COLUMN "reasoning_per_million" DECIMAL(18,8);
ALTER TABLE "projects_ai_model_route_pricing" ADD CONSTRAINT "projects_ai_model_route_pricing_service_tier_check" CHECK ("service_tier" IS NULL OR "service_tier" IN ('fast', 'priority', 'flex', 'batch'));
-- Prisma cannot express a partial unique index with an expression.
CREATE UNIQUE INDEX "projects_ai_model_route_pricing_open_key" ON "projects_ai_model_route_pricing" ("model_key", "route_key", COALESCE("service_tier", '')) WHERE "effective_to" IS NULL;

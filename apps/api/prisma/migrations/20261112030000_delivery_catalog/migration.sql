CREATE TABLE "projects_delivery_offerings" (
  "id" TEXT PRIMARY KEY, "tenant_id" TEXT NOT NULL, "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL, "description" TEXT NOT NULL, "base_capability_id" TEXT,
  "status" TEXT NOT NULL, "created_at" BIGINT NOT NULL, "updated_at" BIGINT NOT NULL
);
CREATE UNIQUE INDEX ON "projects_delivery_offerings" ("tenant_id", "id");
CREATE INDEX ON "projects_delivery_offerings" ("tenant_id", "status");

CREATE TABLE "projects_delivery_capabilities" (
  "id" TEXT PRIMARY KEY, "tenant_id" TEXT NOT NULL, "offering_id" TEXT,
  "name" TEXT NOT NULL, "description" TEXT NOT NULL, "kind" TEXT NOT NULL,
  "requirements" JSONB NOT NULL, "effort_min_hours" DOUBLE PRECISION NOT NULL,
  "effort_max_hours" DOUBLE PRECISION NOT NULL, "integration_target" JSONB,
  "created_at" BIGINT NOT NULL, "updated_at" BIGINT NOT NULL
);
CREATE UNIQUE INDEX ON "projects_delivery_capabilities" ("tenant_id", "id");
CREATE INDEX ON "projects_delivery_capabilities" ("tenant_id", "offering_id");

CREATE TABLE "projects_delivery_capability_prices" (
  "id" TEXT PRIMARY KEY, "tenant_id" TEXT NOT NULL, "capability_id" TEXT NOT NULL,
  "billing_item_id" TEXT NOT NULL, "pricing" TEXT NOT NULL, "unit_label" TEXT,
  "created_at" BIGINT NOT NULL, "updated_at" BIGINT NOT NULL
);
CREATE UNIQUE INDEX ON "projects_delivery_capability_prices" ("tenant_id", "id");
CREATE INDEX ON "projects_delivery_capability_prices" ("tenant_id", "capability_id");

CREATE TABLE "projects_delivery_capability_starters" (
  "id" TEXT PRIMARY KEY, "tenant_id" TEXT NOT NULL, "capability_id" TEXT NOT NULL,
  "path" TEXT NOT NULL, "commit_sha" TEXT NOT NULL, "created_at" BIGINT NOT NULL
);
CREATE UNIQUE INDEX ON "projects_delivery_capability_starters" ("tenant_id", "id");
CREATE INDEX ON "projects_delivery_capability_starters" ("tenant_id", "capability_id");

CREATE TABLE "projects_delivery_engagement_selections" (
  "id" TEXT PRIMARY KEY, "tenant_id" TEXT NOT NULL, "engagement_id" TEXT NOT NULL,
  "offering_id" TEXT NOT NULL, "capabilities" JSONB NOT NULL, "starters" JSONB NOT NULL,
  "catalog_rows" JSONB NOT NULL, "status" TEXT NOT NULL, "supersedes_id" TEXT,
  "project_id" TEXT, "baseline_id" TEXT, "quote_id" TEXT, "change_order_id" TEXT,
  "generated" JSONB, "created_at" BIGINT NOT NULL, "updated_at" BIGINT NOT NULL
);
CREATE UNIQUE INDEX ON "projects_delivery_engagement_selections" ("tenant_id", "id");
CREATE INDEX ON "projects_delivery_engagement_selections" ("tenant_id", "engagement_id");

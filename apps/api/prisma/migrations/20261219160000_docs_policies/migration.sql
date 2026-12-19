-- Documentation policy (D04, D08).
--
-- One organization row (project_id null) and optional project rows. A null
-- column inherits from the organization row, then the built-in default
-- (required, contracts, stripe). The docs.depth, docs.approval and docs.gate
-- preferences move into the policy and their values are deleted (pre-launch,
-- no fallback). Team-scoped values have no policy level and are dropped.

CREATE TABLE "projects_docs_policies" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT,
    "enforcement" TEXT,
    "scope" TEXT,
    "profile" TEXT,
    "depth" TEXT,
    "discovery" JSONB,
    "agent_rights" JSONB,
    "publishing" JSONB,
    "default_visibility" TEXT,
    "floor" JSONB,
    "updated_by" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_policies_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_docs_policies_enforcement_valid"
      CHECK ("enforcement" IS NULL OR "enforcement" IN ('disabled', 'advisory', 'required', 'strict')),
    CONSTRAINT "projects_docs_policies_scope_valid"
      CHECK ("scope" IS NULL OR "scope" IN ('contracts', 'all')),
    CONSTRAINT "projects_docs_policies_depth_valid"
      CHECK ("depth" IS NULL OR "depth" IN ('basic', 'standard', 'extensive')),
    CONSTRAINT "projects_docs_policies_floor_on_organization_row"
      CHECK ("floor" IS NULL OR "project_id" IS NULL)
);

CREATE UNIQUE INDEX "projects_docs_policies_tenant_id_project_id_key" ON "projects_docs_policies"("tenant_id", "project_id") NULLS NOT DISTINCT;

ALTER TABLE "projects_docs_policies" ADD CONSTRAINT "projects_docs_policies_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_docs_policies" ADD CONSTRAINT "projects_docs_policies_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Move organization and project preference values into policy rows.
CREATE TABLE "docs_policy_moves" AS
SELECT
  "tenant"."id" AS "tenant_id",
  CASE WHEN "value"."scope_type" = 'project' THEN "project"."id" END AS "project_id",
  "value"."key",
  "value"."value" #>> '{}' AS "text_value"
FROM "preference_values" AS "value"
JOIN "projects_tenants" AS "tenant"
  ON "tenant"."organization_id" = "value"."organization_id"
LEFT JOIN "projects_projects" AS "project"
  ON "value"."scope_type" = 'project'
 AND "project"."tenant_id" = "tenant"."id"
 AND "project"."id" = "value"."scope_id"
WHERE "value"."key" IN ('docs.depth', 'docs.approval', 'docs.gate')
  AND (
    "value"."scope_type" = 'organization'
    OR ("value"."scope_type" = 'project' AND "project"."id" IS NOT NULL)
  );

INSERT INTO "projects_docs_policies" ("id", "tenant_id", "project_id", "created_at", "updated_at")
SELECT
  'dpol_' || replace(gen_random_uuid()::TEXT, '-', ''),
  "scopes"."tenant_id",
  "scopes"."project_id",
  floor(extract(epoch FROM clock_timestamp()))::BIGINT,
  floor(extract(epoch FROM clock_timestamp()))::BIGINT
FROM (SELECT DISTINCT "tenant_id", "project_id" FROM "docs_policy_moves") AS "scopes"
ON CONFLICT DO NOTHING;

UPDATE "projects_docs_policies" AS "policy"
SET "depth" = "move"."text_value"
FROM "docs_policy_moves" AS "move"
WHERE "move"."key" = 'docs.depth'
  AND "move"."text_value" IN ('basic', 'standard', 'extensive')
  AND "policy"."tenant_id" = "move"."tenant_id"
  AND "policy"."project_id" IS NOT DISTINCT FROM "move"."project_id";

UPDATE "projects_docs_policies" AS "policy"
SET "publishing" = jsonb_build_object('requireReview', "move"."text_value" = 'on')
FROM "docs_policy_moves" AS "move"
WHERE "move"."key" = 'docs.approval'
  AND "move"."text_value" IN ('on', 'off')
  AND "policy"."tenant_id" = "move"."tenant_id"
  AND "policy"."project_id" IS NOT DISTINCT FROM "move"."project_id";

-- An explicit gate keeps its meaning: off stays non-blocking (advisory),
-- contracts and all become required with that scope.
UPDATE "projects_docs_policies" AS "policy"
SET
  "enforcement" = CASE WHEN "move"."text_value" = 'off' THEN 'advisory' ELSE 'required' END,
  "scope" = CASE WHEN "move"."text_value" = 'all' THEN 'all' ELSE 'contracts' END
FROM "docs_policy_moves" AS "move"
WHERE "move"."key" = 'docs.gate'
  AND "move"."text_value" IN ('off', 'contracts', 'all')
  AND "policy"."tenant_id" = "move"."tenant_id"
  AND "policy"."project_id" IS NOT DISTINCT FROM "move"."project_id";

DELETE FROM "preference_values"
WHERE "key" IN ('docs.depth', 'docs.approval', 'docs.gate');

DROP TABLE "docs_policy_moves";

-- Release units, versioned Releases, change entries and deployments.
-- Clean cut: existing Releases move onto one generated release unit per Project.

-- DropIndex
DROP INDEX "projects_releases_project_id_name_key";

-- CreateTable
CREATE TABLE "projects_release_units" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "software_entity_id" TEXT NOT NULL,
    "package_name" TEXT,
    "repository_id" TEXT,
    "source_path" TEXT,
    "distribution" TEXT NOT NULL DEFAULT 'none',
    "tag_prefix" TEXT NOT NULL,
    "release_policy" TEXT NOT NULL DEFAULT 'manual',
    "deploy_config" JSONB,
    "notes_template" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_release_units_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "projects_releases" ADD COLUMN     "approved_at" BIGINT,
ADD COLUMN     "approved_by_user_id" TEXT,
ADD COLUMN     "artifact" JSONB,
ADD COLUMN     "bill_of_materials" JSONB,
ADD COLUMN     "build_number" INTEGER,
ADD COLUMN     "channel" TEXT NOT NULL DEFAULT 'stable',
ADD COLUMN     "commit_sha" TEXT,
ADD COLUMN     "notes" JSONB,
ADD COLUMN     "published_at" BIGINT,
ADD COLUMN     "release_unit_id" TEXT,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "standards_snapshot" JSONB,
ADD COLUMN     "tag" TEXT,
ADD COLUMN     "version" TEXT,
ALTER COLUMN "status" SET DEFAULT 'draft';

-- CreateTable
CREATE TABLE "projects_change_entries" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "release_unit_id" TEXT NOT NULL,
    "release_id" TEXT,
    "bump" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "user_visible" BOOLEAN NOT NULL DEFAULT true,
    "breaking" BOOLEAN NOT NULL DEFAULT false,
    "migration" TEXT,
    "source" TEXT NOT NULL,
    "commit_sha" TEXT,
    "pull_request_url" TEXT,
    "issue_id" TEXT,
    "execution_id" TEXT,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_change_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_deployments" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "release_id" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "edition" TEXT NOT NULL DEFAULT 'none',
    "provider" TEXT NOT NULL,
    "provider_deploy_id" TEXT,
    "url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'started',
    "actor_user_id" TEXT,
    "actor_execution_id" TEXT,
    "replaces_deployment_id" TEXT,
    "started_at" BIGINT NOT NULL,
    "finished_at" BIGINT,
    "verification_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_deployments_pkey" PRIMARY KEY ("id")
);

-- Data step: one generated Software entity and release unit per Project that has Releases.
INSERT INTO "projects_software_entities" (
  "id", "tenant_id", "project_id", "key", "name", "kind", "origin", "created_at", "updated_at"
)
SELECT
  'swent_' || md5('release-unit-entity:' || p."id"),
  p."tenant_id",
  p."id",
  CASE WHEN EXISTS (
    SELECT 1 FROM "projects_software_entities" e
    WHERE e."tenant_id" = p."tenant_id" AND e."project_id" = p."id" AND e."key" = p."slug"
  ) THEN p."slug" || '-release' ELSE p."slug" END,
  p."name",
  'application',
  'generated',
  EXTRACT(EPOCH FROM now())::BIGINT,
  EXTRACT(EPOCH FROM now())::BIGINT
FROM "projects_projects" p
WHERE EXISTS (SELECT 1 FROM "projects_releases" r WHERE r."project_id" = p."id");

INSERT INTO "projects_release_units" (
  "id", "tenant_id", "project_id", "software_entity_id", "tag_prefix", "created_at", "updated_at"
)
SELECT
  'relu_' || md5('release-unit:' || p."id"),
  p."tenant_id",
  p."id",
  'swent_' || md5('release-unit-entity:' || p."id"),
  p."slug",
  EXTRACT(EPOCH FROM now())::BIGINT,
  EXTRACT(EPOCH FROM now())::BIGINT
FROM "projects_projects" p
WHERE EXISTS (SELECT 1 FROM "projects_releases" r WHERE r."project_id" = p."id");

-- Versions: a name that parses as 0.x.y (after stripping a leading "v") keeps it; the rest
-- become 0.0.<n> in creation order, numbered above every parsed 0.0.x in the same Project.
WITH parsed AS (
  SELECT
    r."id",
    r."project_id",
    r."created_at",
    regexp_replace(r."name", '^v', '') AS candidate,
    regexp_replace(r."name", '^v', '') ~ '^0\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' AS is_version
  FROM "projects_releases" r
),
ranked AS (
  SELECT
    p.*,
    CASE WHEN p.is_version
      THEN row_number() OVER (PARTITION BY p."project_id", p.candidate ORDER BY p."created_at", p."id")
      ELSE 0 END AS duplicate_rank
  FROM parsed p
),
unparsed AS (
  SELECT
    k."id",
    row_number() OVER (PARTITION BY k."project_id" ORDER BY k."created_at", k."id")
      + COALESCE((
        SELECT max(split_part(o.candidate, '.', 3)::INT)
        FROM ranked o
        WHERE o."project_id" = k."project_id"
          AND o.is_version AND o.duplicate_rank = 1
          AND split_part(o.candidate, '.', 2) = '0'
      ), 0) AS patch
  FROM ranked k
  WHERE NOT k.is_version OR k.duplicate_rank > 1
)
UPDATE "projects_releases" r
SET
  "version" = CASE
    WHEN rk.is_version AND rk.duplicate_rank = 1 THEN rk.candidate
    ELSE '0.0.' || u.patch
  END,
  "release_unit_id" = 'relu_' || md5('release-unit:' || r."project_id"),
  "status" = CASE r."status"
    WHEN 'planned' THEN 'draft'
    WHEN 'released' THEN 'released'
    WHEN 'archived' THEN 'withdrawn'
    ELSE r."status"
  END,
  "published_at" = CASE WHEN r."status" = 'released' THEN r."released_at" END
FROM ranked rk
LEFT JOIN unparsed u ON u."id" = rk."id"
WHERE rk."id" = r."id";

ALTER TABLE "projects_releases" ALTER COLUMN "release_unit_id" SET NOT NULL;
ALTER TABLE "projects_releases" ALTER COLUMN "version" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "projects_release_units_software_entity_id_key" ON "projects_release_units"("software_entity_id");

-- CreateIndex
CREATE INDEX "projects_release_units_tenant_id_project_id_idx" ON "projects_release_units"("tenant_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_release_units_tenant_id_package_name_key" ON "projects_release_units"("tenant_id", "package_name");

-- CreateIndex
CREATE UNIQUE INDEX "projects_release_units_tenant_id_tag_prefix_key" ON "projects_release_units"("tenant_id", "tag_prefix");

-- CreateIndex
CREATE UNIQUE INDEX "projects_release_units_id_tenant_id_key" ON "projects_release_units"("id", "tenant_id");

-- CreateIndex
CREATE INDEX "projects_change_entries_tenant_id_release_unit_id_release_i_idx" ON "projects_change_entries"("tenant_id", "release_unit_id", "release_id");

-- CreateIndex
CREATE INDEX "projects_deployments_tenant_id_release_id_idx" ON "projects_deployments"("tenant_id", "release_id");

-- CreateIndex
CREATE INDEX "projects_deployments_tenant_id_environment_status_idx" ON "projects_deployments"("tenant_id", "environment", "status");

-- CreateIndex
CREATE INDEX "projects_releases_tenant_id_release_unit_id_status_idx" ON "projects_releases"("tenant_id", "release_unit_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "projects_releases_release_unit_id_version_key" ON "projects_releases"("release_unit_id", "version");

-- AddForeignKey
ALTER TABLE "projects_release_units" ADD CONSTRAINT "projects_release_units_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_release_units" ADD CONSTRAINT "projects_release_units_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_release_units" ADD CONSTRAINT "projects_release_units_software_entity_id_fkey" FOREIGN KEY ("software_entity_id") REFERENCES "projects_software_entities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_release_units" ADD CONSTRAINT "projects_release_units_repository_id_fkey" FOREIGN KEY ("repository_id") REFERENCES "projects_repositories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_releases" ADD CONSTRAINT "projects_releases_release_unit_id_fkey" FOREIGN KEY ("release_unit_id") REFERENCES "projects_release_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_change_entries" ADD CONSTRAINT "projects_change_entries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_change_entries" ADD CONSTRAINT "projects_change_entries_release_unit_id_fkey" FOREIGN KEY ("release_unit_id") REFERENCES "projects_release_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_change_entries" ADD CONSTRAINT "projects_change_entries_release_id_fkey" FOREIGN KEY ("release_id") REFERENCES "projects_releases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_deployments" ADD CONSTRAINT "projects_deployments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_deployments" ADD CONSTRAINT "projects_deployments_release_id_fkey" FOREIGN KEY ("release_id") REFERENCES "projects_releases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_deployments" ADD CONSTRAINT "projects_deployments_replaces_deployment_id_fkey" FOREIGN KEY ("replaces_deployment_id") REFERENCES "projects_deployments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Guidance is owned per organization and scope; slugs are unique per scope.
ALTER TABLE "guidance_artifacts" DROP CONSTRAINT IF EXISTS "guidance_artifacts_owner_type_check";
ALTER TABLE "guidance_artifacts" DROP CONSTRAINT IF EXISTS "guidance_artifacts_owner_id_check";
ALTER TABLE "guidance_artifacts" DROP CONSTRAINT IF EXISTS "guidance_artifacts_scope_type_check";
ALTER TABLE "guidance_artifacts" DROP CONSTRAINT IF EXISTS "guidance_artifacts_scope_id_check";
ALTER TABLE "guidance_artifacts" DROP CONSTRAINT IF EXISTS "guidance_artifacts_slug_key";

ALTER TABLE "guidance_artifacts"
  ADD COLUMN "organization_id" TEXT,
  ADD COLUMN "scope_key" TEXT,
  ADD COLUMN "locked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "source_mode" TEXT NOT NULL DEFAULT 'projects',
  ADD COLUMN "source_repository_id" TEXT,
  ADD COLUMN "source_path" TEXT,
  ADD COLUMN "source_revision" TEXT,
  ADD COLUMN "source_checksum" TEXT,
  ADD COLUMN "source_synced_at" BIGINT;

UPDATE "guidance_artifacts"
  SET "scope_key" = "scope_type" || ':' || COALESCE("scope_id", '*'),
      "organization_id" = CASE WHEN "scope_type" = 'organization' THEN "scope_id" ELSE NULL END;
-- Existing project-scoped rows (if any) cannot be attributed; they are none in practice.
ALTER TABLE "guidance_artifacts" ALTER COLUMN "scope_key" SET NOT NULL;

ALTER TABLE "guidance_artifacts" ADD CONSTRAINT "guidance_artifacts_owner_type_check"
  CHECK ("owner_type" IN ('system', 'organization'));
ALTER TABLE "guidance_artifacts" ADD CONSTRAINT "guidance_artifacts_scope_type_check"
  CHECK ("scope_type" IN ('system', 'organization', 'team', 'project'));
ALTER TABLE "guidance_artifacts" ADD CONSTRAINT "guidance_artifacts_source_mode_check"
  CHECK ("source_mode" IN ('projects', 'repository', 'mirrored'));
ALTER TABLE "guidance_artifacts" ADD CONSTRAINT "guidance_artifacts_scope_key_check"
  CHECK ("scope_key" = "scope_type" || ':' || COALESCE("scope_id", '*'));
ALTER TABLE "guidance_artifacts" ADD CONSTRAINT "guidance_artifacts_tenant_check"
  CHECK (
    ("scope_type" = 'system' AND "scope_id" IS NULL AND "organization_id" IS NULL)
    OR ("scope_type" = 'organization' AND "scope_id" IS NULL AND "organization_id" IS NULL)
    OR ("scope_type" = 'organization' AND "scope_id" IS NOT NULL AND "organization_id" = "scope_id")
    OR ("scope_type" IN ('team', 'project') AND "scope_id" IS NOT NULL AND "organization_id" IS NOT NULL)
  ) NOT VALID;
ALTER TABLE "guidance_artifacts" ADD CONSTRAINT "guidance_artifacts_owner_check"
  CHECK (("owner_type" = 'system' AND "owner_id" IS NULL) OR ("owner_type" = 'organization' AND "owner_id" = "organization_id"));

CREATE UNIQUE INDEX "guidance_artifacts_scope_key_slug_key" ON "guidance_artifacts"("scope_key", "slug");
CREATE INDEX "guidance_artifacts_organization_id_slug_idx" ON "guidance_artifacts"("organization_id", "slug");

ALTER TABLE "guidance_revisions" DROP CONSTRAINT IF EXISTS "guidance_revisions_body_markdown_check";
ALTER TABLE "guidance_revisions" ADD CONSTRAINT "guidance_revisions_body_markdown_check"
  CHECK (octet_length("body_markdown") <= 131072);

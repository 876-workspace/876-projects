-- AlterTable
ALTER TABLE "projects_repositories" ADD COLUMN     "last_observed_at" BIGINT,
ADD COLUMN     "last_observed_revision" TEXT;

-- AlterTable
ALTER TABLE "projects_implementation_runs" ADD COLUMN     "docs_note" TEXT,
ADD COLUMN     "docs_status" TEXT,
ADD COLUMN     "head_revision" TEXT,
ADD COLUMN     "public_contract_changed" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "projects_implementation_briefs" ADD COLUMN     "goal" TEXT;

-- AlterTable
ALTER TABLE "projects_implementation_decisions" ADD COLUMN     "created_by_execution_id" TEXT,
ADD COLUMN     "created_by_user_id" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'decision';

-- AlterTable
ALTER TABLE "projects_project_development_policies" ALTER COLUMN "tracking_mode" SET DEFAULT 'light';

-- CreateTable
CREATE TABLE "projects_software_entities" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "kind" TEXT NOT NULL,
    "profile" TEXT NOT NULL DEFAULT 'generic',
    "summary" TEXT,
    "lifecycle" TEXT NOT NULL DEFAULT 'active',
    "doc_depth" TEXT NOT NULL DEFAULT 'stub',
    "review_state" TEXT NOT NULL DEFAULT 'accepted',
    "origin" TEXT NOT NULL DEFAULT 'manual',
    "evidence_source" TEXT NOT NULL DEFAULT 'human',
    "confidence" TEXT NOT NULL DEFAULT 'medium',
    "verification_state" TEXT NOT NULL DEFAULT 'inferred',
    "parent_entity_id" TEXT,
    "doc_page_id" TEXT,
    "attributes" JSONB,
    "client_visible" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "archived_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_software_entities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_software_entity_relations" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "from_entity_id" TEXT NOT NULL,
    "to_entity_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "note" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_software_entity_relations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_software_entity_links" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_software_entity_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_software_bindings" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "repository_id" TEXT,
    "kind" TEXT NOT NULL,
    "locator" TEXT NOT NULL,
    "identity_key" TEXT NOT NULL,
    "symbol_name" TEXT,
    "symbol_kind" TEXT,
    "language" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_software_bindings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_software_binding_links" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "binding_id" TEXT NOT NULL,
    "owner_type" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "label" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "range_start" INTEGER,
    "range_end" INTEGER,
    "evidence_source" TEXT NOT NULL DEFAULT 'agent-inference',
    "confidence" TEXT NOT NULL DEFAULT 'medium',
    "verification_state" TEXT NOT NULL DEFAULT 'inferred',
    "observed_revision" TEXT,
    "observed_content_hash" TEXT,
    "verified_at" BIGINT,
    "verified_by_kind" TEXT,
    "verified_by_user_id" TEXT,
    "verified_by_execution_id" TEXT,
    "freshness" TEXT NOT NULL DEFAULT 'unverified',
    "freshness_reason" TEXT,
    "freshness_run_id" TEXT,
    "suggested_new_locator" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_software_binding_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_repository_changes" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "repository_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "run_id" TEXT,
    "base_revision" TEXT,
    "head_revision" TEXT,
    "source_ref" TEXT NOT NULL,
    "truncated" BOOLEAN NOT NULL DEFAULT false,
    "observed_at" BIGINT NOT NULL,

    CONSTRAINT "projects_repository_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_repository_changed_paths" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "change_id" TEXT NOT NULL,
    "repository_id" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "old_path" TEXT,
    "status" TEXT NOT NULL,
    "observed_at" BIGINT NOT NULL,

    CONSTRAINT "projects_repository_changed_paths_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_software_entities_tenant_id_project_id_kind_idx" ON "projects_software_entities"("tenant_id", "project_id", "kind");

-- CreateIndex
CREATE INDEX "projects_software_entities_tenant_id_project_id_parent_enti_idx" ON "projects_software_entities"("tenant_id", "project_id", "parent_entity_id");

-- CreateIndex
CREATE INDEX "projects_software_entities_tenant_id_project_id_review_stat_idx" ON "projects_software_entities"("tenant_id", "project_id", "review_state");

-- CreateIndex
CREATE UNIQUE INDEX "projects_software_entities_tenant_id_project_id_key_key" ON "projects_software_entities"("tenant_id", "project_id", "key");

-- CreateIndex
CREATE INDEX "projects_software_entity_relations_tenant_id_to_entity_id_idx" ON "projects_software_entity_relations"("tenant_id", "to_entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_software_entity_relations_from_entity_id_to_entity_key" ON "projects_software_entity_relations"("from_entity_id", "to_entity_id", "type");

-- CreateIndex
CREATE INDEX "projects_software_entity_links_tenant_id_subject_type_subje_idx" ON "projects_software_entity_links"("tenant_id", "subject_type", "subject_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_software_entity_links_entity_id_subject_type_subje_key" ON "projects_software_entity_links"("entity_id", "subject_type", "subject_id", "relation");

-- CreateIndex
CREATE INDEX "projects_software_bindings_tenant_id_repository_id_kind_loc_idx" ON "projects_software_bindings"("tenant_id", "repository_id", "kind", "locator");

-- CreateIndex
CREATE UNIQUE INDEX "projects_software_bindings_tenant_id_identity_key_key" ON "projects_software_bindings"("tenant_id", "identity_key");

-- CreateIndex
CREATE INDEX "projects_software_binding_links_tenant_id_project_id_freshn_idx" ON "projects_software_binding_links"("tenant_id", "project_id", "freshness");

-- CreateIndex
CREATE INDEX "projects_software_binding_links_tenant_id_binding_id_idx" ON "projects_software_binding_links"("tenant_id", "binding_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_software_binding_links_owner_type_owner_id_binding_key" ON "projects_software_binding_links"("owner_type", "owner_id", "binding_id", "role");

-- CreateIndex
CREATE INDEX "projects_repository_changes_tenant_id_repository_id_observe_idx" ON "projects_repository_changes"("tenant_id", "repository_id", "observed_at");

-- CreateIndex
CREATE UNIQUE INDEX "projects_repository_changes_tenant_id_source_ref_key" ON "projects_repository_changes"("tenant_id", "source_ref");

-- CreateIndex
CREATE INDEX "projects_repository_changed_paths_tenant_id_repository_id_p_idx" ON "projects_repository_changed_paths"("tenant_id", "repository_id", "path", "observed_at");

-- AddForeignKey
ALTER TABLE "projects_software_entities" ADD CONSTRAINT "projects_software_entities_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_entities" ADD CONSTRAINT "projects_software_entities_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_entities" ADD CONSTRAINT "projects_software_entities_parent_entity_id_fkey" FOREIGN KEY ("parent_entity_id") REFERENCES "projects_software_entities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_entity_relations" ADD CONSTRAINT "projects_software_entity_relations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_entity_relations" ADD CONSTRAINT "projects_software_entity_relations_from_entity_id_fkey" FOREIGN KEY ("from_entity_id") REFERENCES "projects_software_entities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_entity_relations" ADD CONSTRAINT "projects_software_entity_relations_to_entity_id_fkey" FOREIGN KEY ("to_entity_id") REFERENCES "projects_software_entities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_entity_links" ADD CONSTRAINT "projects_software_entity_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_entity_links" ADD CONSTRAINT "projects_software_entity_links_entity_id_fkey" FOREIGN KEY ("entity_id") REFERENCES "projects_software_entities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_bindings" ADD CONSTRAINT "projects_software_bindings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_bindings" ADD CONSTRAINT "projects_software_bindings_repository_id_fkey" FOREIGN KEY ("repository_id") REFERENCES "projects_repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_binding_links" ADD CONSTRAINT "projects_software_binding_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_binding_links" ADD CONSTRAINT "projects_software_binding_links_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_binding_links" ADD CONSTRAINT "projects_software_binding_links_binding_id_fkey" FOREIGN KEY ("binding_id") REFERENCES "projects_software_bindings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_repository_changes" ADD CONSTRAINT "projects_repository_changes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_repository_changes" ADD CONSTRAINT "projects_repository_changes_repository_id_fkey" FOREIGN KEY ("repository_id") REFERENCES "projects_repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_repository_changed_paths" ADD CONSTRAINT "projects_repository_changed_paths_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_repository_changed_paths" ADD CONSTRAINT "projects_repository_changed_paths_change_id_fkey" FOREIGN KEY ("change_id") REFERENCES "projects_repository_changes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

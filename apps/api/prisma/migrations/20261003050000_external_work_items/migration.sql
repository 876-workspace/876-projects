-- CreateTable
CREATE TABLE "projects_external_work_item_links" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "work_item_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "repository_id" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "external_number" INTEGER NOT NULL,
    "external_node_id" TEXT,
    "url" TEXT NOT NULL,
    "repository_name" TEXT NOT NULL,
    "title_snapshot" TEXT NOT NULL,
    "external_type" TEXT,
    "external_state" TEXT NOT NULL,
    "publication_token" TEXT,
    "rendered_body_hash" TEXT,
    "formal_document" JSONB,
    "origin" TEXT NOT NULL,
    "availability" TEXT NOT NULL DEFAULT 'available',
    "external_updated_at" BIGINT NOT NULL,
    "last_synced_at" BIGINT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_external_work_item_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_external_publications" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "work_item_id" TEXT NOT NULL,
    "repository_id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'reserved',
    "formal_document" JSONB NOT NULL,
    "remote_issue_number" INTEGER,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_external_publications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_github_workspace_installations" (
    "installation_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "account_login" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_github_workspace_installations_pkey" PRIMARY KEY ("installation_id")
);

-- CreateTable
CREATE TABLE "projects_github_repository_connections" (
    "repository_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "installation_id" TEXT NOT NULL,
    "github_repository_id" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_github_repository_connections_pkey" PRIMARY KEY ("repository_id")
);

-- CreateTable
CREATE TABLE "projects_github_project_configs" (
    "project_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "publication_policy" TEXT NOT NULL DEFAULT 'suggest',
    "primary_repository_id" TEXT,
    "type_mappings" JSONB NOT NULL DEFAULT '{}',
    "label_mappings" JSONB NOT NULL DEFAULT '{}',
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_github_project_configs_pkey" PRIMARY KEY ("project_id")
);

-- CreateTable
CREATE TABLE "projects_github_webhook_receipts" (
    "delivery_id" TEXT NOT NULL,
    "installation_id" TEXT NOT NULL,
    "github_repository_id" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" BIGINT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_github_webhook_receipts_pkey" PRIMARY KEY ("delivery_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_external_work_item_links_publication_token_key" ON "projects_external_work_item_links"("publication_token");

-- CreateIndex
CREATE INDEX "projects_external_work_item_links_tenant_id_work_item_id_idx" ON "projects_external_work_item_links"("tenant_id", "work_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_external_work_item_links_tenant_id_provider_extern_key" ON "projects_external_work_item_links"("tenant_id", "provider", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_external_work_item_links_tenant_id_work_item_id_pr_key" ON "projects_external_work_item_links"("tenant_id", "work_item_id", "provider", "repository_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_external_publications_token_key" ON "projects_external_publications"("token");

-- CreateIndex
CREATE UNIQUE INDEX "projects_external_publications_tenant_id_work_item_id_repos_key" ON "projects_external_publications"("tenant_id", "work_item_id", "repository_id");

-- CreateIndex
CREATE INDEX "projects_github_workspace_installations_tenant_id_idx" ON "projects_github_workspace_installations"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_github_repository_connections_tenant_id_github_rep_key" ON "projects_github_repository_connections"("tenant_id", "github_repository_id");

-- CreateIndex
CREATE INDEX "projects_github_webhook_receipts_status_next_attempt_at_idx" ON "projects_github_webhook_receipts"("status", "next_attempt_at");

-- AddForeignKey
ALTER TABLE "projects_external_work_item_links" ADD CONSTRAINT "projects_external_work_item_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_external_work_item_links" ADD CONSTRAINT "projects_external_work_item_links_work_item_id_fkey" FOREIGN KEY ("work_item_id") REFERENCES "projects_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_external_work_item_links" ADD CONSTRAINT "projects_external_work_item_links_repository_id_fkey" FOREIGN KEY ("repository_id") REFERENCES "projects_repositories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_external_publications" ADD CONSTRAINT "projects_external_publications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_external_publications" ADD CONSTRAINT "projects_external_publications_work_item_id_fkey" FOREIGN KEY ("work_item_id") REFERENCES "projects_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_external_publications" ADD CONSTRAINT "projects_external_publications_repository_id_fkey" FOREIGN KEY ("repository_id") REFERENCES "projects_repositories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_github_workspace_installations" ADD CONSTRAINT "projects_github_workspace_installations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_github_repository_connections" ADD CONSTRAINT "projects_github_repository_connections_installation_id_fkey" FOREIGN KEY ("installation_id") REFERENCES "projects_github_workspace_installations"("installation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_github_repository_connections" ADD CONSTRAINT "projects_github_repository_connections_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_github_repository_connections" ADD CONSTRAINT "projects_github_repository_connections_repository_id_fkey" FOREIGN KEY ("repository_id") REFERENCES "projects_repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_github_project_configs" ADD CONSTRAINT "projects_github_project_configs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_github_project_configs" ADD CONSTRAINT "projects_github_project_configs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

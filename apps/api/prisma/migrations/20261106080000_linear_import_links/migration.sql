-- AlterTable
ALTER TABLE "projects_comments" ADD COLUMN "import_attribution" JSONB;

-- CreateTable
CREATE TABLE "projects_external_import_links" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "imported_at" BIGINT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_external_import_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_external_import_links_tenant_id_provider_kind_exte_key" ON "projects_external_import_links"("tenant_id", "provider", "kind", "external_id");

-- CreateIndex
CREATE INDEX "projects_external_import_links_tenant_id_entity_id_idx" ON "projects_external_import_links"("tenant_id", "entity_id");

-- AddForeignKey
ALTER TABLE "projects_external_import_links" ADD CONSTRAINT "projects_external_import_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

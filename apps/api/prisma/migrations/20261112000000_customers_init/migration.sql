-- CreateTable projects_customer_project_links
CREATE TABLE "projects_customer_project_links" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "billing_customer_id" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'primary',
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_customer_project_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable projects_engagements
CREATE TABLE "projects_engagements" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "billing_customer_id" TEXT NOT NULL,
    "billing_project_id" TEXT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'inquiry',
    "owner_user_id" TEXT NOT NULL,
    "primary_contact_id" TEXT,
    "starts_at" BIGINT,
    "target_end_at" BIGINT,
    "completed_at" BIGINT,
    "warranty_ends_at" BIGINT,
    "coverage_notes" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_engagements_pkey" PRIMARY KEY ("id")
);

-- CreateTable projects_engagement_projects
CREATE TABLE "projects_engagement_projects" (
    "tenant_id" TEXT NOT NULL,
    "engagement_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'primary',
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_engagement_projects_pkey" PRIMARY KEY ("engagement_id","project_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_customer_project_links_unique" ON "projects_customer_project_links"("tenant_id", "project_id", "billing_customer_id");
CREATE INDEX "projects_customer_project_links_tenant_customer_idx" ON "projects_customer_project_links"("tenant_id", "billing_customer_id");
CREATE INDEX "projects_customer_project_links_tenant_project_idx" ON "projects_customer_project_links"("tenant_id", "project_id");
-- At most one primary customer link per (tenant_id, project_id).
CREATE UNIQUE INDEX "projects_customer_project_links_one_primary_idx" ON "projects_customer_project_links"("tenant_id", "project_id") WHERE "is_primary" = true;

CREATE UNIQUE INDEX "projects_engagements_tenant_id_key" ON "projects_engagements"("tenant_id", "id");
CREATE UNIQUE INDEX "projects_engagements_tenant_number_key" ON "projects_engagements"("tenant_id", "number");
CREATE UNIQUE INDEX "projects_engagements_tenant_billing_project_key" ON "projects_engagements"("tenant_id", "billing_project_id");
CREATE INDEX "projects_engagements_tenant_customer_idx" ON "projects_engagements"("tenant_id", "billing_customer_id");
CREATE INDEX "projects_engagements_tenant_status_idx" ON "projects_engagements"("tenant_id", "status");

CREATE INDEX "projects_engagement_projects_tenant_engagement_idx" ON "projects_engagement_projects"("tenant_id", "engagement_id");
CREATE INDEX "projects_engagement_projects_tenant_project_idx" ON "projects_engagement_projects"("tenant_id", "project_id");

-- AddForeignKey
ALTER TABLE "projects_engagement_projects" ADD CONSTRAINT "projects_engagement_projects_engagement_fkey" FOREIGN KEY ("tenant_id", "engagement_id") REFERENCES "projects_engagements"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

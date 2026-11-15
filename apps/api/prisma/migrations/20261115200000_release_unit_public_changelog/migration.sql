-- Add opt-in public changelog flag on ReleaseUnit and optional organization slug on Tenant.

-- AlterTable
ALTER TABLE "projects_release_units" ADD COLUMN "public_changelog" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "projects_tenants" ADD COLUMN "organization_slug" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "projects_tenants_organization_slug_key" ON "projects_tenants"("organization_slug");

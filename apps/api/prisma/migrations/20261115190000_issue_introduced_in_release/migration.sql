-- Track which Release introduced a regression bug on an Issue.

-- AlterTable
ALTER TABLE "projects_issues" ADD COLUMN "introduced_in_release_id" TEXT;

-- CreateIndex
CREATE INDEX "projects_issues_tenant_id_introduced_in_release_id_idx" ON "projects_issues"("tenant_id", "introduced_in_release_id");

-- AddForeignKey
ALTER TABLE "projects_issues" ADD CONSTRAINT "projects_issues_introduced_in_release_id_fkey" FOREIGN KEY ("introduced_in_release_id") REFERENCES "projects_releases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

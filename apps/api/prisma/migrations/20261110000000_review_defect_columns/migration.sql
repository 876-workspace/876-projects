-- AlterTable
ALTER TABLE "projects_execution_reviews" ADD COLUMN "escaped" BOOLEAN NOT NULL DEFAULT false;
UPDATE "projects_execution_reviews" SET "escaped" = true WHERE "source_ref" LIKE 'escaped:%';

-- AlterTable
ALTER TABLE "projects_review_findings" ADD COLUMN "machine_key" TEXT,
ADD COLUMN "updated_by_user_id" TEXT,
ADD COLUMN "updated_by_execution_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "projects_review_findings_review_id_machine_key_key" ON "projects_review_findings"("review_id", "machine_key");

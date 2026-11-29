-- AlterTable
ALTER TABLE "projects_verifications"
ALTER COLUMN "run_id" DROP NOT NULL,
ADD COLUMN "subject_type" TEXT NOT NULL DEFAULT 'run',
ADD COLUMN "subject_id" TEXT,
ADD COLUMN "metadata" JSONB;

-- CreateIndex
CREATE INDEX "projects_verifications_tenant_id_subject_type_subject_id_ki_idx"
ON "projects_verifications"("tenant_id", "subject_type", "subject_id", "kind", "created_at");

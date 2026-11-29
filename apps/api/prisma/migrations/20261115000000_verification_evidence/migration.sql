-- AlterTable
ALTER TABLE "projects_verifications" ADD COLUMN     "fingerprint" TEXT,
ADD COLUMN     "machine_id" TEXT,
ADD COLUMN     "exit_code" INTEGER,
ADD COLUMN     "started_at" BIGINT,
ADD COLUMN     "finished_at" BIGINT,
ADD COLUMN     "toolchain" JSONB,
ADD COLUMN     "output_digest" TEXT;

-- AlterTable
ALTER TABLE "projects_project_development_policies" ADD COLUMN     "verification_reuse" TEXT NOT NULL DEFAULT 'allowed';

-- CreateIndex
CREATE INDEX "projects_verifications_tenant_id_run_id_fingerprint_idx" ON "projects_verifications"("tenant_id", "run_id", "fingerprint");

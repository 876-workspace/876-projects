-- AlterTable
ALTER TABLE "projects_labels" ADD COLUMN "parent_id" TEXT,
 ADD COLUMN "is_group" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "projects_labels_tenant_id_parent_id_idx" ON "projects_labels"("tenant_id", "parent_id");

-- AddForeignKey
ALTER TABLE "projects_labels" ADD CONSTRAINT "projects_labels_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "projects_labels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

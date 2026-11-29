CREATE TABLE "projects_plan_documents" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_plan_documents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_plan_documents_plan_id_path_key" ON "projects_plan_documents"("plan_id", "path");
CREATE INDEX "projects_plan_documents_tenant_id_plan_id_kind_idx" ON "projects_plan_documents"("tenant_id", "plan_id", "kind");
ALTER TABLE "projects_plan_documents" ADD CONSTRAINT "projects_plan_documents_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_plan_documents" ADD CONSTRAINT "projects_plan_documents_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "projects_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
